/**
 * TV SHOP Cloud Studio — Main Controller
 * Full sync across: Online Studio (admin.html), Client Portal (articles.html / article.html / articles/*.html),
 * and TV Box / Mobile App (index.html) via config.json & GitHub REST API.
 */

import { StudioArticleEditor, localImageCache, cleanRepoImagePath } from './admin-editor.js?v=20261214_01';

const GITHUB_OWNER = 'tvshopru';
const GITHUB_REPO = 'sup.tvshop';
const CONFIG_PATH = 'config.json';
const SITE_BASE_URL = 'https://tvshopru.github.io/sup.tvshop';
const GITHUB_RAW_BASE = `https://raw.githubusercontent.com/${GITHUB_OWNER}/${GITHUB_REPO}/main/`;

let portalConfig = {};
let activeArticleIdx = 0;
let activeInstIdx = 0;
let activeGitHubToken = null;
let currentConfigSha = null;

let articleFilterStatus = 'all';
let articleSearchQuery = '';
let hasUnsavedChanges = false;
const dirtyArticleIds = new Set();
const deletedArticleIds = new Set();

let editorCtrl = null;
let isLoadingArticleIntoEditor = false;

// ==========================================================================
// 1. Utilities & Toast Notifications
// ==========================================================================
function showToast(message, type = 'info') {
    const container = document.getElementById('toast-container');
    if (!container) return;

    const toast = document.createElement('div');
    toast.className = `toast ${type}`;

    let icon = 'ℹ️';
    if (type === 'success') icon = '✅';
    if (type === 'error') icon = '⚠️';

    toast.innerHTML = `<span>${icon}</span><span>${escapeHtml(message)}</span>`;
    container.appendChild(toast);

    setTimeout(() => {
        toast.style.opacity = '0';
        toast.style.transform = 'translateY(10px)';
        toast.style.transition = 'all 0.25s ease';
        setTimeout(() => toast.remove(), 250);
    }, 3600);
}

function escapeHtml(str) {
    if (str === null || str === undefined) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function formatRussianDateToday() {
    const months = ['января', 'февраля', 'марта', 'апреля', 'мая', 'июня', 'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря'];
    const now = new Date();
    return `${now.getDate()} ${months[now.getMonth()]} ${now.getFullYear()}`;
}

function markUnsaved(articleId = null) {
    hasUnsavedChanges = true;
    if (articleId) dirtyArticleIds.add(articleId);
    const badge = document.getElementById('unsaved-indicator');
    if (badge) {
        badge.textContent = '• Есть несохранённые правки';
        badge.className = 'unsaved-pill is-dirty';
    }
}

function markSaved() {
    hasUnsavedChanges = false;
    const badge = document.getElementById('unsaved-indicator');
    if (badge) {
        badge.textContent = '✓ Синхронизировано';
        badge.className = 'unsaved-pill is-clean';
    }
}

function resolveImgForAdminPreview(url) {
    const clean = cleanRepoImagePath(url || '');
    if (!clean) return 'app_logo.png?v=2';
    if (localImageCache.has(clean)) return localImageCache.get(clean);
    return clean;
}

// ==========================================================================
// 2. Web Crypto API — AES-256-GCM + PBKDF2 Token Vault
// ==========================================================================
async function deriveEncryptionKey(password, saltUint8) {
    const enc = new TextEncoder();
    const keyMaterial = await crypto.subtle.importKey(
        'raw',
        enc.encode(password),
        { name: 'PBKDF2' },
        false,
        ['deriveKey']
    );
    return crypto.subtle.deriveKey(
        { name: 'PBKDF2', salt: saltUint8, iterations: 100000, hash: 'SHA-256' },
        keyMaterial,
        { name: 'AES-GCM', length: 256 },
        false,
        ['encrypt', 'decrypt']
    );
}

async function encryptToken(token, password) {
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const key = await deriveEncryptionKey(password, salt);
    const enc = new TextEncoder();
    const ciphertext = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(token));
    return {
        salt: Array.from(salt).map(b => b.toString(16).padStart(2, '0')).join(''),
        iv: Array.from(iv).map(b => b.toString(16).padStart(2, '0')).join(''),
        data: Array.from(new Uint8Array(ciphertext)).map(b => b.toString(16).padStart(2, '0')).join('')
    };
}

async function decryptToken(encryptedPayload, password) {
    const salt = new Uint8Array(encryptedPayload.salt.match(/.{1,2}/g).map(b => parseInt(b, 16)));
    const iv = new Uint8Array(encryptedPayload.iv.match(/.{1,2}/g).map(b => parseInt(b, 16)));
    const data = new Uint8Array(encryptedPayload.data.match(/.{1,2}/g).map(b => parseInt(b, 16)));

    const key = await deriveEncryptionKey(password, salt);
    const decryptedBuffer = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, data);
    return new TextDecoder().decode(decryptedBuffer);
}

function decodeBase64Utf8(base64Str) {
    const cleanStr = (base64Str || '').replace(/\s/g, '');
    const binaryStr = atob(cleanStr);
    const bytes = new Uint8Array(binaryStr.length);
    for (let i = 0; i < binaryStr.length; i++) {
        bytes[i] = binaryStr.charCodeAt(i);
    }
    return new TextDecoder('utf-8').decode(bytes);
}

function encodeBase64Utf8(str) {
    const bytes = new TextEncoder().encode(str);
    let binaryStr = '';
    for (let i = 0; i < bytes.length; i++) {
        binaryStr += String.fromCharCode(bytes[i]);
    }
    return btoa(binaryStr);
}

function encodeArrayBufferToBase64(buffer) {
    let binary = '';
    const bytes = new Uint8Array(buffer);
    for (let i = 0; i < bytes.byteLength; i++) {
        binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
}

// ==========================================================================
// 3. Direct GitHub REST API Client
// ==========================================================================
async function githubApiRequest(endpoint, method = 'GET', body = null, token = activeGitHubToken) {
    const url = `https://api.github.com${endpoint}`;
    const headers = {
        'Accept': 'application/vnd.github.v3+json',
        'Authorization': `Bearer ${token}`
    };

    const options = { method, headers };
    if (body) {
        options.body = JSON.stringify(body);
        headers['Content-Type'] = 'application/json';
    }

    const response = await fetch(url, options);
    if (!response.ok) {
        const errorData = await response.json().catch(() => ({}));
        throw new Error(errorData.message || `Ошибка GitHub API (${response.status}: ${response.statusText})`);
    }
    if (response.status === 204) return {};
    return await response.json();
}

async function verifyGitHubToken(token) {
    const repoData = await githubApiRequest(`/repos/${GITHUB_OWNER}/${GITHUB_REPO}`, 'GET', null, token);
    return !!(repoData && repoData.permissions && (repoData.permissions.push === true || repoData.permissions.admin === true));
}

async function uploadMediaFileToGitHub(file) {
    const arrayBuffer = await file.arrayBuffer();
    const base64Data = encodeArrayBufferToBase64(arrayBuffer);

    const extMatch = (file.name || '').match(/\.([a-z0-9]+)$/i);
    const ext = extMatch ? extMatch[1].toLowerCase() : 'png';
    const baseName = (file.name || 'image').replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 36) || 'image';
    const filename = `${Date.now()}_${baseName}.${ext}`;
    const filePath = `img/${filename}`;

    const blobUrl = URL.createObjectURL(file);
    localImageCache.set(filePath, blobUrl);

    await githubApiRequest(`/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/${filePath}`, 'PUT', {
        message: `Upload media asset: ${filename} via Online Studio`,
        content: base64Data,
        branch: 'main'
    });

    return filePath;
}

async function publishStaticArticleFile(art) {
    if (!art || !art.id || !window.ArticleRenderer || typeof window.ArticleRenderer.generateArticleHtml !== 'function') {
        return;
    }
    const artHtml = window.ArticleRenderer.generateArticleHtml(art, {
        baseUrl: SITE_BASE_URL,
        supportTg: portalConfig.supportTg,
        supportMax: portalConfig.supportMax
    });
    const artPath = `articles/${encodeURIComponent(art.id)}.html`;

    let artSha = null;
    try {
        const info = await githubApiRequest(`/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/${artPath}?ref=main&t=${Date.now()}`);
        artSha = info.sha;
    } catch (e) {
        // Not yet created
    }

    const payload = {
        message: `Publish static article: ${art.title || art.id}`,
        content: encodeBase64Utf8(artHtml),
        branch: 'main'
    };
    if (artSha) payload.sha = artSha;

    await githubApiRequest(`/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/${artPath}`, 'PUT', payload);
}

async function deleteStaticArticleFile(artId) {
    if (!artId) return;
    const artPath = `articles/${encodeURIComponent(artId)}.html`;
    try {
        const info = await githubApiRequest(`/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/${artPath}?ref=main&t=${Date.now()}`);
        if (info && info.sha) {
            await githubApiRequest(`/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/${artPath}`, 'DELETE', {
                message: `Remove deleted article page: ${artId}`,
                sha: info.sha,
                branch: 'main'
            });
        }
    } catch (e) {
        // Ignore if already absent (404)
    }
}

async function loadPortalConfigFromGitHub() {
    showToast('Загрузка данных портала с GitHub...', 'info');
    const data = await githubApiRequest(`/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/${CONFIG_PATH}?ref=main&t=${Date.now()}`);
    currentConfigSha = data.sha;
    portalConfig = JSON.parse(decodeBase64Utf8(data.content));

    if (!Array.isArray(portalConfig.articles)) portalConfig.articles = [];
    if (!Array.isArray(portalConfig.news)) portalConfig.news = [];
    if (!Array.isArray(portalConfig.instructions)) portalConfig.instructions = [];
    if (!Array.isArray(portalConfig.products)) portalConfig.products = [];
    if (!portalConfig.promo) portalConfig.promo = {};

    dirtyArticleIds.clear();
    deletedArticleIds.clear();

    populateAllViews();
    markSaved();
    showToast('Данные загружены и синхронизированы!', 'success');
}

function recomputePublishedPinning() {
    if (!Array.isArray(portalConfig.articles)) return;
    let pubCount = 0;
    portalConfig.articles.forEach(a => {
        if (!a) return;
        const isDraft = (a.status === 'draft' || a.isDraft === true || a.draft === true);
        if (!isDraft && pubCount < 3) {
            a.pinned = true;
            pubCount++;
        } else {
            a.pinned = false;
        }
    });
}

async function savePortalConfigToGitHub() {
    const pubBtns = document.querySelectorAll('#btn-publish-main, .btn-save-general');
    pubBtns.forEach(b => { b.disabled = true; });
    const mainBtn = document.getElementById('btn-publish-main');
    const prevMainHtml = mainBtn ? mainBtn.innerHTML : '';
    if (mainBtn) mainBtn.innerHTML = `<span class="ed-mini-spinner"></span><span>Публикация...</span>`;

    try {
        if (editorCtrl && editorCtrl.hasPendingUploads()) {
            showToast('Дожидаемся завершения загрузки фото...', 'info');
            await editorCtrl.awaitPendingUploads();
        }

        syncCurrentArticleFromEditor();
        gatherGeneralForms();
        recomputePublishedPinning();

        const curArt = portalConfig.articles[activeArticleIdx];
        if (curArt && curArt.id) dirtyArticleIds.add(curArt.id);

        showToast('Сохранение config.json на GitHub...', 'info');
        const jsonString = JSON.stringify(portalConfig, null, 2);
        const base64Content = encodeBase64Utf8(jsonString);

        try {
            const info = await githubApiRequest(`/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/${CONFIG_PATH}?ref=main&t=${Date.now()}`);
            currentConfigSha = info.sha;
        } catch (e) {}

        const commitRes = await githubApiRequest(`/repos/${GITHUB_OWNER}/${GITHUB_REPO}/contents/${CONFIG_PATH}`, 'PUT', {
            message: 'Update portal configuration via TV SHOP Studio',
            content: base64Content,
            sha: currentConfigSha,
            branch: 'main'
        });
        currentConfigSha = commitRes.content.sha;

        // Publish static HTML pages for all dirty articles
        for (const artId of Array.from(dirtyArticleIds)) {
            const artObj = portalConfig.articles.find(a => a && a.id === artId);
            if (artObj) {
                await publishStaticArticleFile(artObj);
            }
        }
        dirtyArticleIds.clear();

        // Delete static pages for removed articles
        for (const delId of Array.from(deletedArticleIds)) {
            await deleteStaticArticleFile(delId);
        }
        deletedArticleIds.clear();

        renderArticlesList();
        markSaved();
        showToast('Успешно опубликовано! Сайт и ТВ-панель обновятся через ~20–40 сек.', 'success');
    } catch (err) {
        showToast('Ошибка публикации: ' + err.message, 'error');
    } finally {
        pubBtns.forEach(b => { b.disabled = false; });
        if (mainBtn) mainBtn.innerHTML = prevMainHtml;
    }
}

async function rebuildAllStaticArticles() {
    if (!Array.isArray(portalConfig.articles) || !portalConfig.articles.length) return;
    if (!confirm(`Пересобрать статические HTML-страницы для всех ${portalConfig.articles.length} статей? Это обновит шаблоны и контакты во всех файлах articles/*.html.`)) {
        return;
    }

    const btn = document.getElementById('btn-rebuild-all-html');
    if (btn) {
        btn.disabled = true;
        btn.textContent = 'Пересборка...';
    }

    try {
        gatherGeneralForms();
        const total = portalConfig.articles.length;
        for (let i = 0; i < total; i++) {
            const art = portalConfig.articles[i];
            if (btn) btn.textContent = `Пересборка ${i + 1} / ${total}...`;
            await publishStaticArticleFile(art);
        }
        showToast(`Все ${total} HTML-страниц статей пересобраны и опубликованы!`, 'success');
    } catch (err) {
        showToast('Ошибка пересборки: ' + err.message, 'error');
    } finally {
        if (btn) {
            btn.disabled = false;
            btn.textContent = '🔄 Пересобрать все HTML-страницы статей';
        }
    }
}

// ==========================================================================
// 4. Articles Management & Sync
// ==========================================================================
function syncCurrentArticleFromEditor() {
    if (!portalConfig.articles || !portalConfig.articles[activeArticleIdx]) return;
    const art = portalConfig.articles[activeArticleIdx];

    const titleEl = document.getElementById('article-title-input');
    const dateEl = document.getElementById('article-date-input');
    const catEl = document.getElementById('article-category-input');
    const vidEl = document.getElementById('article-video-input');
    const statusEl = document.getElementById('select-article-status');

    if (titleEl) art.title = titleEl.value.trim();
    if (dateEl) art.date = dateEl.value.trim();
    if (catEl) art.category = catEl.value.trim();
    if (vidEl) art.videoUrl = vidEl.value.trim();
    if (statusEl) art.status = statusEl.value;

    if (editorCtrl) {
        art.contentHtml = editorCtrl.getHtml();
        art.editorVersion = 2;
        delete art.contentData;
    }
}

function updateVideoBannerPreview(url) {
    const banner = document.getElementById('live-video-banner-preview');
    const link = document.getElementById('live-video-banner-link');
    const toggleBtn = document.getElementById('btn-toggle-video-field');
    const hasUrl = !!(url && url.trim());

    if (banner && link) {
        banner.style.display = hasUrl ? 'block' : 'none';
        if (hasUrl) link.href = url.trim();
    }
    if (toggleBtn) {
        toggleBtn.classList.toggle('has-video', hasUrl);
        toggleBtn.textContent = hasUrl ? '🎬 Видео прикреплено' : '🎬 + Видео';
    }
}

function updateStatusPillStyle(statusVal) {
    const sel = document.getElementById('select-article-status');
    if (sel) {
        sel.classList.toggle('is-draft', statusVal === 'draft');
    }
}

function selectArticle(idx) {
    if (!portalConfig.articles || !portalConfig.articles[idx]) return;
    activeArticleIdx = idx;
    const art = portalConfig.articles[idx];

    isLoadingArticleIntoEditor = true;

    const titleEl = document.getElementById('article-title-input');
    const dateEl = document.getElementById('article-date-input');
    const catEl = document.getElementById('article-category-input');
    const vidEl = document.getElementById('article-video-input');
    const statusEl = document.getElementById('select-article-status');
    const linkText = document.getElementById('link-preview-text');
    const openTabBtn = document.getElementById('btn-open-article-tab');
    const videoRow = document.getElementById('video-url-inline-row');

    if (titleEl) {
        titleEl.value = art.title || '';
        titleEl.style.height = 'auto';
        titleEl.style.height = titleEl.scrollHeight + 'px';
    }
    if (dateEl) dateEl.value = art.date || '';
    if (catEl) catEl.value = art.category || '';
    if (vidEl) {
        vidEl.value = art.videoUrl || '';
        updateVideoBannerPreview(art.videoUrl);
    }
    if (videoRow) {
        videoRow.style.display = (art.videoUrl && art.videoUrl.trim()) ? 'flex' : 'none';
    }
    if (statusEl) {
        const st = (art.status === 'draft' || art.isDraft) ? 'draft' : 'published';
        statusEl.value = st;
        updateStatusPillStyle(st);
    }

    const artUrl = `articles/${encodeURIComponent(art.id)}.html`;
    if (linkText) linkText.textContent = artUrl;
    if (openTabBtn) openTabBtn.href = artUrl;

    // Resolve HTML to load into TipTap: render legacy Editor.js blocks cleanly via ArticleRenderer if present
    let htmlToLoad = '';
    if (window.ArticleRenderer && typeof window.ArticleRenderer.render === 'function') {
        htmlToLoad = window.ArticleRenderer.render(art);
    } else {
        htmlToLoad = art.contentHtml || '';
    }

    if (editorCtrl) {
        editorCtrl.setContent(htmlToLoad || '<p></p>');
    }

    // Highlight active item & close mobile articles drawer if open
    document.querySelectorAll('.article-item').forEach(el => {
        el.classList.toggle('active', parseInt(el.dataset.idx, 10) === idx);
    });

    const emptyState = document.getElementById('article-empty-state');
    const editorArea = document.getElementById('article-editor-area');
    if (emptyState && editorArea) {
        emptyState.style.display = 'none';
        editorArea.style.display = 'flex';
    }

    closeMobileArticlesDrawer();
    setTimeout(() => { isLoadingArticleIntoEditor = false; }, 60);
}

let draggedItemIndex = null;
let isDraggingActive = false;

function renderArticlesList() {
    const listEl = document.getElementById('articles-list');
    if (!listEl) return;

    const articles = portalConfig.articles || [];
    const countAll = articles.length;
    const countPub = articles.filter(a => a && a.status !== 'draft').length;
    const countDraft = articles.filter(a => a && a.status === 'draft').length;

    const elAll = document.getElementById('count-all');
    const elPub = document.getElementById('count-pub');
    const elDraft = document.getElementById('count-draft');
    if (elAll) elAll.textContent = countAll;
    if (elPub) elPub.textContent = countPub;
    if (elDraft) elDraft.textContent = countDraft;

    const filtered = articles.map((art, idx) => ({ art, idx })).filter(({ art }) => {
        if (!art) return false;
        if (articleFilterStatus === 'published' && art.status === 'draft') return false;
        if (articleFilterStatus === 'draft' && art.status !== 'draft') return false;
        if (articleSearchQuery) {
            const q = articleSearchQuery.toLowerCase();
            const t = (art.title || '').toLowerCase();
            const c = (art.category || '').toLowerCase();
            if (!t.includes(q) && !c.includes(q)) return false;
        }
        return true;
    });

    if (filtered.length === 0) {
        listEl.innerHTML = `<div class="articles-empty-msg">Статей не найдено</div>`;
        return;
    }

    const isDefaultView = (articleFilterStatus === 'all' && !articleSearchQuery);
    let htmlParts = [];
    let publishedRank = 0;
    let dividerInserted = false;

    filtered.forEach(({ art, idx }) => {
        const isAct = idx === activeArticleIdx;
        const isDraft = art.status === 'draft';
        let isPinned = false;
        if (isDefaultView && !isDraft && publishedRank < 3) {
            isPinned = true;
            publishedRank++;
        }

        const statusBadge = isDraft
            ? `<span class="badge-status draft">Черновик</span>`
            : `<span class="badge-status published">Опубл.</span>`;
        const pinBadge = isPinned
            ? `<span class="badge-status pinned" title="Закреплено в топе на сайте">📌 Закреп</span>`
            : '';
        const catBadge = art.category ? `<span class="item-category">${escapeHtml(art.category)}</span>` : '';
        const title = escapeHtml(art.title || 'Без названия');
        const date = escapeHtml(art.date || '');

        htmlParts.push(`
            <div class="article-item ${isAct ? 'active' : ''}" data-idx="${idx}" draggable="${isDefaultView ? 'true' : 'false'}">
                <div class="article-item-main">
                    <div class="item-title">${title}</div>
                    <div class="item-meta">
                        ${pinBadge}
                        ${statusBadge}
                        ${catBadge}
                        <span>${date}</span>
                    </div>
                </div>
                ${isDefaultView ? `
                <div class="article-item-move" title="Изменить порядок (или перетащите мышкой)">
                    <button type="button" class="btn-art-move" data-dir="-1" data-idx="${idx}" title="Выше">↑</button>
                    <button type="button" class="btn-art-move" data-dir="1" data-idx="${idx}" title="Ниже">↓</button>
                </div>` : ''}
            </div>
        `);

        if (isDefaultView && !dividerInserted && publishedRank === 3 && filtered.length > 3) {
            dividerInserted = true;
            htmlParts.push(`<div class="articles-pinned-divider"><span>Остальные статьи</span></div>`);
        }
    });

    listEl.innerHTML = htmlParts.join('');

    listEl.querySelectorAll('.btn-art-move').forEach(btn => {
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            const fromIdx = parseInt(btn.dataset.idx, 10);
            const dir = parseInt(btn.dataset.dir, 10);
            const toIdx = fromIdx + dir;
            if (toIdx < 0 || toIdx >= portalConfig.articles.length) return;
            moveArticleOrder(fromIdx, toIdx);
        });
    });

    listEl.querySelectorAll('.article-item').forEach(el => {
        el.addEventListener('click', () => {
            if (isDraggingActive) return;
            const idx = parseInt(el.dataset.idx, 10);
            if (idx === activeArticleIdx) {
                closeMobileArticlesDrawer();
                return;
            }
            syncCurrentArticleFromEditor();
            selectArticle(idx);
        });
    });

    if (isDefaultView) {
        const items = listEl.querySelectorAll('.article-item');
        items.forEach(item => {
            item.addEventListener('dragstart', (e) => {
                isDraggingActive = true;
                draggedItemIndex = parseInt(item.dataset.idx, 10);
                item.classList.add('dragging');
                e.dataTransfer.effectAllowed = 'move';
                e.dataTransfer.setData('text/plain', String(draggedItemIndex));
            });

            item.addEventListener('dragend', () => {
                item.classList.remove('dragging');
                listEl.querySelectorAll('.article-item').forEach(el => el.classList.remove('drag-over-top', 'drag-over-bottom'));
                draggedItemIndex = null;
                setTimeout(() => { isDraggingActive = false; }, 60);
            });

            item.addEventListener('dragover', (e) => {
                e.preventDefault();
                e.dataTransfer.dropEffect = 'move';
                const targetIdx = parseInt(item.dataset.idx, 10);
                if (draggedItemIndex === null || draggedItemIndex === targetIdx) return;

                const rect = item.getBoundingClientRect();
                const relY = e.clientY - rect.top;
                item.classList.toggle('drag-over-top', relY < rect.height / 2);
                item.classList.toggle('drag-over-bottom', relY >= rect.height / 2);
            });

            item.addEventListener('dragleave', () => {
                item.classList.remove('drag-over-top', 'drag-over-bottom');
            });

            item.addEventListener('drop', (e) => {
                e.preventDefault();
                const fromIdx = draggedItemIndex;
                const toIdx = parseInt(item.dataset.idx, 10);
                if (fromIdx === null || fromIdx === toIdx) return;

                const isBottom = item.classList.contains('drag-over-bottom');
                item.classList.remove('drag-over-top', 'drag-over-bottom', 'dragging');

                let insertIdx = isBottom ? toIdx + 1 : toIdx;
                if (fromIdx < insertIdx) insertIdx--;
                if (fromIdx === insertIdx) return;

                moveArticleOrder(fromIdx, insertIdx);
            });
        });
    }
}

function moveArticleOrder(fromIdx, insertIdx) {
    syncCurrentArticleFromEditor();
    const activeArtId = (portalConfig.articles && portalConfig.articles[activeArticleIdx])
        ? portalConfig.articles[activeArticleIdx].id
        : null;

    const [moved] = portalConfig.articles.splice(fromIdx, 1);
    portalConfig.articles.splice(insertIdx, 0, moved);
    recomputePublishedPinning();

    if (activeArtId) {
        activeArticleIdx = Math.max(0, portalConfig.articles.findIndex(a => a && a.id === activeArtId));
    }

    markUnsaved();
    renderArticlesList();
    showToast('Порядок обновлён! Первые 3 опубликованные закреплены 📌', 'success');
}

function createNewArticle() {
    if (!Array.isArray(portalConfig.articles)) portalConfig.articles = [];
    syncCurrentArticleFromEditor();

    const newId = `art-${Date.now()}`;
    const newArt = {
        id: newId,
        title: 'Новая статья',
        date: formatRussianDateToday(),
        status: 'published',
        category: 'Общее',
        videoUrl: '',
        contentHtml: '<p></p>',
        editorVersion: 2
    };

    portalConfig.articles.unshift(newArt);
    recomputePublishedPinning();
    activeArticleIdx = 0;
    markUnsaved(newId);
    renderArticlesList();
    selectArticle(0);

    const titleInput = document.getElementById('article-title-input');
    if (titleInput) {
        titleInput.focus();
        titleInput.select();
    }
    showToast('Создана новая статья!', 'info');
}

function duplicateCurrentArticle() {
    if (!portalConfig.articles || !portalConfig.articles[activeArticleIdx]) return;
    syncCurrentArticleFromEditor();
    const cur = portalConfig.articles[activeArticleIdx];

    const copy = JSON.parse(JSON.stringify(cur));
    copy.id = `art-${Date.now()}`;
    copy.title = `Копия — ${copy.title}`;
    copy.status = 'draft';
    copy.pinned = false;

    portalConfig.articles.splice(activeArticleIdx + 1, 0, copy);
    markUnsaved(copy.id);
    renderArticlesList();
    selectArticle(activeArticleIdx + 1);
    showToast('Статья продублирована как черновик', 'info');
}

function deleteCurrentArticle() {
    if (!portalConfig.articles || !portalConfig.articles[activeArticleIdx]) return;
    const cur = portalConfig.articles[activeArticleIdx];

    if (!confirm(`Удалить статью «${cur.title || cur.id}»? При нажатии «Опубликовать» файл на сайте тоже будет удалён.`)) return;

    if (cur.id) {
        deletedArticleIds.add(cur.id);
        dirtyArticleIds.delete(cur.id);
    }

    portalConfig.articles.splice(activeArticleIdx, 1);
    if (activeArticleIdx >= portalConfig.articles.length) {
        activeArticleIdx = Math.max(0, portalConfig.articles.length - 1);
    }

    recomputePublishedPinning();
    markUnsaved();
    renderArticlesList();

    if (portalConfig.articles.length > 0) {
        selectArticle(activeArticleIdx);
    } else {
        const emptyState = document.getElementById('article-empty-state');
        const editorArea = document.getElementById('article-editor-area');
        if (emptyState && editorArea) {
            emptyState.style.display = 'flex';
            editorArea.style.display = 'none';
        }
    }
    showToast('Статья удалена (нажмите «Опубликовать» для применения)', 'info');
}

// ==========================================================================
// 5. News, Products, Promo, Support & TV Instructions (Synced with index.html)
// ==========================================================================
function renderNewsList() {
    const container = document.getElementById('news-list-container');
    if (!container) return;
    const news = portalConfig.news || [];

    if (news.length === 0) {
        container.innerHTML = `<div class="empty-grid-msg">Новостей пока нет</div>`;
        return;
    }

    container.innerHTML = news.map((item, idx) => `
        <div class="panel-card" data-idx="${idx}">
            <div class="card-header-row">
                <span class="card-badge-idx">#${idx + 1} Новость</span>
                <div class="card-header-actions">
                    <button type="button" class="btn-mini-move" data-dir="-1" data-idx="${idx}" title="Выше">↑</button>
                    <button type="button" class="btn-mini-move" data-dir="1" data-idx="${idx}" title="Ниже">↓</button>
                    <button type="button" class="btn-card-del btn-del-news" data-idx="${idx}">🗑 Удалить</button>
                </div>
            </div>
            <div class="form-row">
                <label>Заголовок новости</label>
                <input type="text" class="form-input news-title" value="${escapeHtml(item.title || '')}" placeholder="Заголовок">
            </div>
            <div class="form-row">
                <label>Дата публикации</label>
                <div class="input-with-action">
                    <input type="text" class="form-input news-date" value="${escapeHtml(item.date || '')}" placeholder="Например: 14 декабря 2026">
                    <button type="button" class="btn-inline-pick btn-news-today" data-idx="${idx}">Сегодня</button>
                </div>
            </div>
            <div class="form-row">
                <label>Текст новости</label>
                <textarea class="form-textarea news-desc" rows="3" placeholder="Краткий текст...">${escapeHtml(item.desc || '')}</textarea>
            </div>
        </div>
    `).join('');

    container.querySelectorAll('.btn-news-today').forEach(btn => {
        btn.addEventListener('click', () => {
            const card = btn.closest('.panel-card');
            const inp = card && card.querySelector('.news-date');
            if (inp) {
                inp.value = formatRussianDateToday();
                markUnsaved();
            }
        });
    });

    container.querySelectorAll('.btn-mini-move').forEach(btn => {
        btn.addEventListener('click', () => {
            gatherGeneralForms();
            const i = parseInt(btn.dataset.idx, 10);
            const j = i + parseInt(btn.dataset.dir, 10);
            if (j < 0 || j >= portalConfig.news.length) return;
            const [m] = portalConfig.news.splice(i, 1);
            portalConfig.news.splice(j, 0, m);
            markUnsaved();
            renderNewsList();
        });
    });

    container.querySelectorAll('.btn-del-news').forEach(btn => {
        btn.addEventListener('click', () => {
            gatherGeneralForms();
            portalConfig.news.splice(parseInt(btn.dataset.idx, 10), 1);
            markUnsaved();
            renderNewsList();
        });
    });
}

function addNewsItem() {
    gatherGeneralForms();
    if (!Array.isArray(portalConfig.news)) portalConfig.news = [];
    portalConfig.news.unshift({
        id: `news-${Date.now()}`,
        title: 'Новая новость',
        date: formatRussianDateToday(),
        desc: ''
    });
    markUnsaved();
    renderNewsList();
}

function renderProductsList() {
    const container = document.getElementById('products-list-container');
    if (!container) return;
    const products = portalConfig.products || [];

    if (products.length === 0) {
        container.innerHTML = `<div class="empty-grid-msg">Товаров пока нет</div>`;
        return;
    }

    container.innerHTML = products.map((item, idx) => {
        const previewSrc = resolveImgForAdminPreview(item.imageUrl || 'app_logo.png');
        const avail = item.available || 'В наличии';
        const cond = item.condition || 'Новое';
        return `
        <div class="panel-card" data-idx="${idx}">
            <div class="card-header-row">
                <span class="card-badge-idx">#${idx + 1} Товар</span>
                <div class="card-header-actions">
                    <button type="button" class="btn-mini-move" data-dir="-1" data-idx="${idx}" title="Выше">↑</button>
                    <button type="button" class="btn-mini-move" data-dir="1" data-idx="${idx}" title="Ниже">↓</button>
                    <button type="button" class="btn-card-del btn-del-prod" data-idx="${idx}">🗑 Удалить</button>
                </div>
            </div>
            <div class="prod-top-preview">
                <img src="${escapeHtml(previewSrc)}" class="prod-thumb-preview" alt="">
                <div style="flex:1; min-width:0;">
                    <div class="form-row">
                        <label>Название товара</label>
                        <input type="text" class="form-input prod-title" value="${escapeHtml(item.title || '')}" placeholder="Название">
                    </div>
                </div>
            </div>
            <div class="form-grid-3">
                <div class="form-row">
                    <label>Цена</label>
                    <input type="text" class="form-input prod-price" value="${escapeHtml(item.price || '')}" placeholder="5 500 руб.">
                </div>
                <div class="form-row">
                    <label>Наличие</label>
                    <select class="form-input prod-avail">
                        <option value="В наличии" ${avail === 'В наличии' ? 'selected' : ''}>В наличии</option>
                        <option value="Под заказ" ${avail === 'Под заказ' ? 'selected' : ''}>Под заказ</option>
                        <option value="Нет в наличии" ${avail === 'Нет в наличии' ? 'selected' : ''}>Нет в наличии</option>
                    </select>
                </div>
                <div class="form-row">
                    <label>Состояние</label>
                    <select class="form-input prod-cond">
                        <option value="Новое" ${cond === 'Новое' ? 'selected' : ''}>Новое</option>
                        <option value="Как новое" ${cond === 'Как новое' ? 'selected' : ''}>Как новое</option>
                        <option value="Б/У" ${cond === 'Б/У' ? 'selected' : ''}>Б/У</option>
                    </select>
                </div>
            </div>
            <div class="form-row">
                <label>Описание</label>
                <textarea class="form-textarea prod-desc" rows="3" placeholder="Характеристики...">${escapeHtml(item.desc || '')}</textarea>
            </div>
            <div class="form-row">
                <label>Фото товара</label>
                <div class="input-with-action">
                    <input type="text" class="form-input prod-img" value="${escapeHtml(item.imageUrl || '')}" placeholder="img/...">
                    <button type="button" class="btn-inline-pick btn-upload-prod-img" data-idx="${idx}">📷 Загрузить</button>
                </div>
            </div>
        </div>
    `;
    }).join('');

    container.querySelectorAll('.prod-thumb-preview').forEach((img, idx) => {
        img.addEventListener('error', () => {
            const clean = cleanRepoImagePath(products[idx]?.imageUrl || '');
            if (clean.startsWith('img/') && !img.dataset.rawTried) {
                img.dataset.rawTried = '1';
                img.src = GITHUB_RAW_BASE + encodeURI(clean);
            }
        });
    });

    container.querySelectorAll('.btn-upload-prod-img').forEach(btn => {
        btn.addEventListener('click', () => {
            pickAndUploadImageFile(async (repoPath) => {
                const card = btn.closest('.panel-card');
                const inp = card.querySelector('.prod-img');
                const thumb = card.querySelector('.prod-thumb-preview');
                if (inp) inp.value = repoPath;
                if (thumb) thumb.src = resolveImgForAdminPreview(repoPath);
                markUnsaved();
            });
        });
    });

    container.querySelectorAll('.btn-mini-move').forEach(btn => {
        btn.addEventListener('click', () => {
            gatherGeneralForms();
            const i = parseInt(btn.dataset.idx, 10);
            const j = i + parseInt(btn.dataset.dir, 10);
            if (j < 0 || j >= portalConfig.products.length) return;
            const [m] = portalConfig.products.splice(i, 1);
            portalConfig.products.splice(j, 0, m);
            markUnsaved();
            renderProductsList();
        });
    });

    container.querySelectorAll('.btn-del-prod').forEach(btn => {
        btn.addEventListener('click', () => {
            gatherGeneralForms();
            portalConfig.products.splice(parseInt(btn.dataset.idx, 10), 1);
            markUnsaved();
            renderProductsList();
        });
    });
}

function addProductItem() {
    gatherGeneralForms();
    if (!Array.isArray(portalConfig.products)) portalConfig.products = [];
    portalConfig.products.unshift({
        id: `prod-${Date.now()}`,
        title: 'Новый товар',
        price: '0 руб.',
        available: 'В наличии',
        condition: 'Новое',
        desc: '',
        imageUrl: 'app_logo.png'
    });
    markUnsaved();
    renderProductsList();
}

// ==========================================================================
// TV Box Instructions Editor (config.instructions — Synced with index.html TV view)
// ==========================================================================
function renderTvInstructionsPane() {
    const listEl = document.getElementById('tv-inst-list');
    const editorWrap = document.getElementById('tv-inst-editor');
    const importSelect = document.getElementById('tv-inst-import-article');

    if (importSelect) {
        const opts = (portalConfig.articles || []).map((a, idx) =>
            `<option value="${idx}">${escapeHtml(a.title || a.id)}</option>`
        ).join('');
        importSelect.innerHTML = `<option value="">— Выбрать статью для импорта —</option>${opts}`;
    }

    const insts = portalConfig.instructions || [];
    if (listEl) {
        if (!insts.length) {
            listEl.innerHTML = `<div class="articles-empty-msg">ТВ-инструкций пока нет</div>`;
        } else {
            listEl.innerHTML = insts.map((inst, idx) => `
                <div class="article-item ${idx === activeInstIdx ? 'active' : ''}" data-iidx="${idx}">
                    <div class="article-item-main">
                        <div class="item-title">${escapeHtml(inst.title || inst.id)}</div>
                        <div class="item-meta">
                            <span class="badge-status published">${inst.type === 'single' ? 'Памятка' : `Шагов: ${(inst.steps || []).length}`}</span>
                            <span>?inst=${escapeHtml(inst.id)}</span>
                        </div>
                    </div>
                </div>
            `).join('');

            listEl.querySelectorAll('.article-item').forEach(el => {
                el.addEventListener('click', () => {
                    gatherTvInstructionEditor();
                    activeInstIdx = parseInt(el.dataset.iidx, 10);
                    renderTvInstructionsPane();
                });
            });
        }
    }

    if (!editorWrap) return;
    if (!insts.length || !insts[activeInstIdx]) {
        editorWrap.innerHTML = `<div class="empty-grid-msg">Выберите или создайте ТВ-инструкцию</div>`;
        return;
    }

    const cur = insts[activeInstIdx];
    const steps = cur.steps || [];

    editorWrap.innerHTML = `
        <div class="panel-card">
            <div class="card-header-row">
                <span class="card-badge-idx">Настройки инструкции на ТВ-приставке (Lampa)</span>
                <button type="button" class="btn-card-del" id="btn-del-tv-inst">🗑 Удалить инструкцию</button>
            </div>
            <div class="form-grid-2">
                <div class="form-row">
                    <label>Название (на экране приставки)</label>
                    <input type="text" id="tv-inst-title" class="form-input" value="${escapeHtml(cur.title || '')}">
                </div>
                <div class="form-row">
                    <label>Режим отображения</label>
                    <select id="tv-inst-type" class="form-input">
                        <option value="steps" ${cur.type !== 'single' ? 'selected' : ''}>Пошагово (Листать влево/вправо)</option>
                        <option value="single" ${cur.type === 'single' ? 'selected' : ''}>Одностраничная памятка</option>
                    </select>
                </div>
            </div>
            <div class="form-row">
                <label>Видеоинструкция (Rutube / YouTube URL)</label>
                <input type="url" id="tv-inst-video" class="form-input" value="${escapeHtml(cur.videoUrl || '')}" placeholder="https://rutube.ru/video/...">
            </div>
        </div>

        <div class="tv-steps-header">
            <h3>Шаги / Карточки (${steps.length})</h3>
            <button type="button" class="btn-secondary" id="btn-add-tv-step">+ Добавить шаг</button>
        </div>

        <div class="tv-steps-list" id="tv-steps-list">
            ${steps.map((st, sIdx) => {
                const imgSrc = resolveImgForAdminPreview(st.imageUrl || 'app_logo.png');
                return `
                <div class="panel-card tv-step-card" data-sidx="${sIdx}">
                    <div class="card-header-row">
                        <span class="card-badge-idx">Шаг ${sIdx + 1}</span>
                        <div class="card-header-actions">
                            <button type="button" class="btn-mini-move btn-step-move" data-dir="-1" data-sidx="${sIdx}">↑</button>
                            <button type="button" class="btn-mini-move btn-step-move" data-dir="1" data-sidx="${sIdx}">↓</button>
                            <button type="button" class="btn-card-del btn-del-tv-step" data-sidx="${sIdx}">🗑</button>
                        </div>
                    </div>
                    <div class="tv-step-grid">
                        <div style="flex:1; display:flex; flex-direction:column; gap:10px;">
                            <div class="form-row">
                                <label>Заголовок шага</label>
                                <input type="text" class="form-input tv-step-title" value="${escapeHtml(st.title || '')}">
                            </div>
                            <div class="form-row">
                                <label>Текст инструкции</label>
                                <textarea class="form-textarea tv-step-text" rows="3">${escapeHtml(st.text || '')}</textarea>
                            </div>
                        </div>
                        <div class="tv-step-img-col">
                            <img src="${escapeHtml(imgSrc)}" class="tv-step-preview-img" alt="">
                            <input type="text" class="form-input tv-step-img" value="${escapeHtml(st.imageUrl || '')}" placeholder="img/...">
                            <button type="button" class="btn-inline-pick btn-upload-step-img" data-sidx="${sIdx}">📷 Загрузить фото</button>
                        </div>
                    </div>
                </div>`;
            }).join('')}
        </div>
    `;

    editorWrap.querySelector('#btn-del-tv-inst')?.addEventListener('click', () => {
        if (!confirm(`Удалить ТВ-инструкцию «${cur.title}»?`)) return;
        portalConfig.instructions.splice(activeInstIdx, 1);
        activeInstIdx = Math.max(0, activeInstIdx - 1);
        markUnsaved();
        renderTvInstructionsPane();
    });

    editorWrap.querySelector('#btn-add-tv-step')?.addEventListener('click', () => {
        gatherTvInstructionEditor();
        cur.steps = cur.steps || [];
        cur.steps.push({
            id: `step-${Date.now()}`,
            title: `Шаг ${cur.steps.length + 1}`,
            text: '',
            imageUrl: 'app_logo.png?v=2'
        });
        markUnsaved();
        renderTvInstructionsPane();
    });

    editorWrap.querySelectorAll('.btn-del-tv-step').forEach(btn => {
        btn.addEventListener('click', () => {
            gatherTvInstructionEditor();
            cur.steps.splice(parseInt(btn.dataset.sidx, 10), 1);
            markUnsaved();
            renderTvInstructionsPane();
        });
    });

    editorWrap.querySelectorAll('.btn-step-move').forEach(btn => {
        btn.addEventListener('click', () => {
            gatherTvInstructionEditor();
            const i = parseInt(btn.dataset.sidx, 10);
            const j = i + parseInt(btn.dataset.dir, 10);
            if (j < 0 || j >= cur.steps.length) return;
            const [m] = cur.steps.splice(i, 1);
            cur.steps.splice(j, 0, m);
            markUnsaved();
            renderTvInstructionsPane();
        });
    });

    editorWrap.querySelectorAll('.btn-upload-step-img').forEach(btn => {
        btn.addEventListener('click', () => {
            pickAndUploadImageFile((repoPath) => {
                const card = btn.closest('.tv-step-card');
                const inp = card.querySelector('.tv-step-img');
                const img = card.querySelector('.tv-step-preview-img');
                if (inp) inp.value = repoPath;
                if (img) img.src = resolveImgForAdminPreview(repoPath);
                gatherTvInstructionEditor();
                markUnsaved();
            });
        });
    });

    editorWrap.querySelectorAll('.tv-step-preview-img').forEach((img, i) => {
        img.addEventListener('error', () => {
            const clean = cleanRepoImagePath(steps[i]?.imageUrl || '');
            if (clean.startsWith('img/') && !img.dataset.rawTried) {
                img.dataset.rawTried = '1';
                img.src = GITHUB_RAW_BASE + encodeURI(clean);
            }
        });
    });
}

function gatherTvInstructionEditor() {
    const insts = portalConfig.instructions || [];
    const cur = insts[activeInstIdx];
    const wrap = document.getElementById('tv-inst-editor');
    if (!cur || !wrap || !wrap.querySelector('#tv-inst-title')) return;

    cur.title = wrap.querySelector('#tv-inst-title').value.trim();
    cur.type = wrap.querySelector('#tv-inst-type').value;
    cur.videoUrl = wrap.querySelector('#tv-inst-video').value.trim();

    const stepCards = wrap.querySelectorAll('.tv-step-card');
    if (Array.isArray(cur.steps)) {
        stepCards.forEach((card, idx) => {
            if (!cur.steps[idx]) return;
            cur.steps[idx].title = card.querySelector('.tv-step-title')?.value.trim() || '';
            cur.steps[idx].text = card.querySelector('.tv-step-text')?.value.trim() || '';
            cur.steps[idx].imageUrl = card.querySelector('.tv-step-img')?.value.trim() || '';
        });
    }
}

function importArticleIntoTvInstruction() {
    const sel = document.getElementById('tv-inst-import-article');
    if (!sel || sel.value === '') {
        showToast('Выберите статью из списка справа, чтобы импортировать шаги', 'info');
        return;
    }
    const artIdx = parseInt(sel.value, 10);
    const art = portalConfig.articles[artIdx];
    if (!art) return;

    const bodyHtml = window.ArticleRenderer ? window.ArticleRenderer.render(art) : (art.contentHtml || '');
    const tmp = document.createElement('div');
    tmp.innerHTML = bodyHtml;

    const steps = [];
    const liNodes = Array.from(tmp.querySelectorAll('ol > li'));

    if (liNodes.length > 0) {
        liNodes.forEach((li, i) => {
            const img = li.querySelector('img');
            let imgUrl = img ? cleanRepoImagePath(img.getAttribute('src') || '') : '';
            // If image sits immediately after this <ol>
            const parentOl = li.closest('ol');
            if (!imgUrl && parentOl && li === parentOl.lastElementChild) {
                const nextFig = parentOl.nextElementSibling;
                if (nextFig && (nextFig.matches('figure') || nextFig.querySelector('img'))) {
                    const nextImg = nextFig.matches('img') ? nextFig : nextFig.querySelector('img');
                    if (nextImg) imgUrl = cleanRepoImagePath(nextImg.getAttribute('src') || '');
                }
            }
            const clone = li.cloneNode(true);
            clone.querySelectorAll('figure, img').forEach(el => el.remove());
            steps.push({
                id: `step-${Date.now()}-${i}`,
                title: `Шаг ${i + 1}`,
                text: clone.textContent.replace(/\s+/g, ' ').trim(),
                imageUrl: imgUrl || 'app_logo.png?v=2'
            });
        });
    } else {
        const imgs = Array.from(tmp.querySelectorAll('img')).map(im => cleanRepoImagePath(im.getAttribute('src') || ''));
        steps.push({
            id: `step-${Date.now()}`,
            title: art.title || 'Памятка',
            text: tmp.textContent.replace(/\n{3,}/g, '\n\n').trim(),
            imageUrl: imgs[0] || 'app_logo.png?v=2'
        });
    }

    if (!Array.isArray(portalConfig.instructions)) portalConfig.instructions = [];
    portalConfig.instructions.unshift({
        id: art.id.startsWith('inst-') ? art.id : `inst-${Date.now()}`,
        title: art.title || 'Новая ТВ-инструкция',
        type: steps.length > 1 ? 'steps' : 'single',
        videoUrl: art.videoUrl || '',
        steps
    });
    activeInstIdx = 0;
    markUnsaved();
    renderTvInstructionsPane();
    showToast(`Импортировано шагов для ТВ: ${steps.length}`, 'success');
}

function populateGeneralForms() {
    const promo = portalConfig.promo || {};
    const setVal = (id, val) => { const el = document.getElementById(id); if (el) el.value = val || ''; };

    setVal('promo-badge', promo.badge);
    setVal('promo-title', promo.title);
    setVal('promo-text', promo.text);
    setVal('promo-action', promo.actionText);
    setVal('promo-link', promo.link || 'https://clck.ru/3UPTFy');
    setVal('promo-image', promo.imageUrl);
    updatePromoLivePreview();

    setVal('support-text', portalConfig.supportText);
    setVal('support-tg', portalConfig.supportTg);
    setVal('support-max', portalConfig.supportMax);
    setVal('support-qr', portalConfig.supportQrUrl);
    setVal('onesignal-id', portalConfig.oneSignalAppId);
}

function updatePromoLivePreview() {
    const preview = document.getElementById('promo-live-preview');
    if (!preview) return;
    const badge = document.getElementById('promo-badge')?.value.trim() || 'Промо';
    const title = document.getElementById('promo-title')?.value.trim() || 'Заголовок акции';
    const text = document.getElementById('promo-text')?.value.trim() || 'Описание услуги...';
    const action = document.getElementById('promo-action')?.value.trim() || 'Подробнее';
    const imgUrl = resolveImgForAdminPreview(document.getElementById('promo-image')?.value.trim() || 'app_logo.png');

    preview.innerHTML = `
        <div class="promo-preview-card">
            <div class="promo-preview-left">
                <span class="promo-preview-badge">${escapeHtml(badge)}</span>
                <h4>${escapeHtml(title)}</h4>
                <p>${escapeHtml(text)}</p>
                <span class="promo-preview-btn">${escapeHtml(action)}</span>
            </div>
            <img src="${escapeHtml(imgUrl)}" alt="" class="promo-preview-img">
        </div>
    `;
}

function gatherGeneralForms() {
    const newsCards = document.querySelectorAll('#news-list-container .panel-card');
    if (newsCards.length > 0 && Array.isArray(portalConfig.news)) {
        newsCards.forEach((card, idx) => {
            if (!portalConfig.news[idx]) return;
            portalConfig.news[idx].title = card.querySelector('.news-title')?.value.trim() || '';
            portalConfig.news[idx].date = card.querySelector('.news-date')?.value.trim() || '';
            portalConfig.news[idx].desc = card.querySelector('.news-desc')?.value.trim() || '';
        });
    }

    const prodCards = document.querySelectorAll('#products-list-container .panel-card');
    if (prodCards.length > 0 && Array.isArray(portalConfig.products)) {
        prodCards.forEach((card, idx) => {
            if (!portalConfig.products[idx]) return;
            portalConfig.products[idx].title = card.querySelector('.prod-title')?.value.trim() || '';
            portalConfig.products[idx].price = card.querySelector('.prod-price')?.value.trim() || '';
            portalConfig.products[idx].available = card.querySelector('.prod-avail')?.value || 'В наличии';
            portalConfig.products[idx].condition = card.querySelector('.prod-cond')?.value || 'Новое';
            portalConfig.products[idx].desc = card.querySelector('.prod-desc')?.value.trim() || '';
            portalConfig.products[idx].imageUrl = card.querySelector('.prod-img')?.value.trim() || '';
        });
    }

    gatherTvInstructionEditor();

    if (!portalConfig.promo) portalConfig.promo = {};
    const getVal = (id) => document.getElementById(id)?.value.trim() || '';
    portalConfig.promo.badge = getVal('promo-badge');
    portalConfig.promo.title = getVal('promo-title');
    portalConfig.promo.text = getVal('promo-text');
    portalConfig.promo.actionText = getVal('promo-action');
    portalConfig.promo.link = getVal('promo-link');
    portalConfig.promo.imageUrl = getVal('promo-image');

    portalConfig.supportText = getVal('support-text');
    portalConfig.supportTg = getVal('support-tg');
    portalConfig.supportMax = getVal('support-max');
    portalConfig.supportQrUrl = getVal('support-qr');
    portalConfig.oneSignalAppId = getVal('onesignal-id');
}

function populateAllViews() {
    renderArticlesList();
    if (portalConfig.articles && portalConfig.articles.length > 0) {
        selectArticle(Math.min(activeArticleIdx, portalConfig.articles.length - 1));
    } else {
        const emptyState = document.getElementById('article-empty-state');
        const editorArea = document.getElementById('article-editor-area');
        if (emptyState && editorArea) {
            emptyState.style.display = 'flex';
            editorArea.style.display = 'none';
        }
    }
    renderNewsList();
    renderProductsList();
    renderTvInstructionsPane();
    populateGeneralForms();
}

function pickAndUploadImageFile(onDone) {
    const picker = document.getElementById('general-image-upload-input');
    if (!picker) return;
    picker.value = '';
    picker.onchange = async () => {
        const file = picker.files && picker.files[0];
        if (!file) return;
        try {
            showToast(`Загрузка ${file.name} в GitHub...`, 'info');
            const repoPath = await uploadMediaFileToGitHub(file);
            onDone(repoPath);
            showToast('Фото загружено и прикреплено!', 'success');
        } catch (err) {
            showToast('Ошибка загрузки: ' + err.message, 'error');
        }
        picker.value = '';
    };
    picker.click();
}

// ==========================================================================
// 6. Live Preview Modal (Desktop & Mobile 1:1)
// ==========================================================================
function openLivePreview() {
    if (!portalConfig.articles || !portalConfig.articles[activeArticleIdx]) return;
    syncCurrentArticleFromEditor();
    const cur = portalConfig.articles[activeArticleIdx];

    const modal = document.getElementById('preview-modal');
    const content = document.getElementById('preview-page-content');
    const badge = document.getElementById('preview-badge-status');

    if (badge) {
        badge.textContent = cur.status === 'draft' ? '🟡 Черновик' : '🟢 Опубликовано';
    }

    if (content) {
        let bodyHtml = window.ArticleRenderer ? window.ArticleRenderer.render(cur) : (cur.contentHtml || '');
        // Swap any freshly uploaded img/... paths to local blob cache or raw fallback inside preview
        const tmp = document.createElement('div');
        tmp.innerHTML = bodyHtml;
        tmp.querySelectorAll('img').forEach(img => {
            const raw = cleanRepoImagePath(img.getAttribute('src') || '');
            if (localImageCache.has(raw)) {
                img.src = localImageCache.get(raw);
            } else if (raw.startsWith('img/')) {
                img.setAttribute('onerror', `if(!this.dataset.r){this.dataset.r=1;this.src='${GITHUB_RAW_BASE}'+encodeURI('${raw}')}`);
            }
        });

        const vidBtn = cur.videoUrl
            ? `<a href="${escapeHtml(cur.videoUrl)}" target="_blank" class="video-banner-btn" style="margin-bottom:22px;"><span>▶️ Смотреть видеоверсию инструкции</span></a>`
            : '';

        content.innerHTML = `
            <div class="live-article-header" style="margin-bottom:22px;">
                <h1 class="article-title" style="font-size:2em;font-weight:800;line-height:1.25;margin-bottom:12px;">${escapeHtml(cur.title || 'Без названия')}</h1>
                <div class="article-meta-row">
                    <span class="author-badge">TV SHOP</span>
                    <span class="meta-dot">•</span>
                    <span class="article-meta-date">${escapeHtml(cur.date || '')}</span>
                    ${cur.category ? `<span class="meta-dot">•</span><span style="background:var(--brand-soft);color:var(--brand-primary);font-weight:700;padding:2px 8px;border-radius:10px;font-size:0.85em;">${escapeHtml(cur.category)}</span>` : ''}
                </div>
            </div>
            ${vidBtn}
            <div class="article-body">
                ${tmp.innerHTML}
            </div>
        `;
    }

    if (modal) modal.style.display = 'flex';
}

function closeLivePreview() {
    const modal = document.getElementById('preview-modal');
    if (modal) modal.style.display = 'none';
}

// ==========================================================================
// 7. Drawer & Responsive Helpers
// ==========================================================================
function closeMobileArticlesDrawer() {
    const col = document.getElementById('articles-sidebar');
    if (col && window.innerWidth <= 960) {
        col.classList.remove('mobile-open');
    }
}

function closeFloatingEditorOverlays() {
    document.querySelectorAll('.ed-btn-floating-popover.is-open').forEach(p => p.classList.remove('is-open'));
    const slash = document.getElementById('ed-slash-menu');
    if (slash) slash.style.display = 'none';
    const bubble = document.getElementById('ed-bubble-menu');
    if (bubble) bubble.style.display = 'none';
}

function toggleArticlesSidebar() {
    closeFloatingEditorOverlays();
    const col = document.getElementById('articles-sidebar');
    if (!col) return;
    if (window.innerWidth <= 960) {
        col.classList.toggle('mobile-open');
    } else {
        col.classList.toggle('desktop-collapsed');
    }
}

// ==========================================================================
// 8. Initialization & Event Wiring
// ==========================================================================
document.addEventListener('DOMContentLoaded', () => {
    // Theme management
    const savedTheme = localStorage.getItem('tvshop_theme') || 'light';
    if (savedTheme === 'dark') document.body.classList.add('dark-theme');

    document.getElementById('btn-theme-toggle')?.addEventListener('click', () => {
        const isDark = document.body.classList.toggle('dark-theme');
        localStorage.setItem('tvshop_theme', isDark ? 'dark' : 'light');
    });

    // Initialize TipTap Editor Controller
    const holderEl = document.getElementById('tiptap-editor');
    if (holderEl) {
        editorCtrl = new StudioArticleEditor({
            holderEl,
            uploadImageFn: uploadMediaFileToGitHub,
            notifyFn: showToast,
            getArticlesList: () => portalConfig.articles || [],
            onUpdate: () => {
                if (isLoadingArticleIntoEditor) return;
                const cur = portalConfig.articles && portalConfig.articles[activeArticleIdx];
                markUnsaved(cur ? cur.id : null);
            }
        });
        editorCtrl.init('<p></p>');
    }

    // Warn before leaving if unsaved edits exist
    window.addEventListener('beforeunload', (e) => {
        if (hasUnsavedChanges) {
            e.preventDefault();
            e.returnValue = '';
        }
    });

    // Rail Navigation
    document.querySelectorAll('.nav-item').forEach(btn => {
        btn.addEventListener('click', () => {
            closeFloatingEditorOverlays();
            if (editorCtrl && portalConfig.articles && portalConfig.articles[activeArticleIdx]) {
                syncCurrentArticleFromEditor();
            }
            gatherGeneralForms();

            document.querySelectorAll('.nav-item').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');

            const targetPane = document.getElementById(btn.dataset.pane);
            document.querySelectorAll('.pane').forEach(p => p.classList.remove('active'));
            if (targetPane) targetPane.classList.add('active');
        });
    });

    // Articles Drawer toggle
    document.getElementById('btn-toggle-articles-list')?.addEventListener('click', toggleArticlesSidebar);
    document.getElementById('btn-close-mobile-drawer')?.addEventListener('click', () => {
        document.getElementById('articles-sidebar')?.classList.remove('mobile-open');
    });

    // Create / Duplicate / Delete / Publish
    document.getElementById('btn-create-article')?.addEventListener('click', createNewArticle);
    document.getElementById('btn-empty-create')?.addEventListener('click', createNewArticle);
    document.getElementById('btn-duplicate-article')?.addEventListener('click', duplicateCurrentArticle);
    document.getElementById('btn-delete-article')?.addEventListener('click', deleteCurrentArticle);
    document.getElementById('btn-publish-main')?.addEventListener('click', savePortalConfigToGitHub);
    document.querySelectorAll('.btn-save-general').forEach(b => b.addEventListener('click', savePortalConfigToGitHub));

    // More Actions Popover
    const moreBtn = document.getElementById('btn-more-actions');
    const moreMenu = document.getElementById('editor-more-menu');
    if (moreBtn && moreMenu) {
        moreBtn.addEventListener('click', (e) => {
            e.stopPropagation();
            moreMenu.classList.toggle('is-open');
        });
        document.addEventListener('click', (e) => {
            if (!moreMenu.contains(e.target) && e.target !== moreBtn) {
                moreMenu.classList.remove('is-open');
            }
        });
        moreMenu.querySelectorAll('button').forEach(b => {
            b.addEventListener('click', () => moreMenu.classList.remove('is-open'));
        });
    }

    document.getElementById('btn-copy-tg-link')?.addEventListener('click', () => {
        const cur = portalConfig.articles && portalConfig.articles[activeArticleIdx];
        if (!cur || !cur.id) return;
        const url = `${SITE_BASE_URL}/articles/${encodeURIComponent(cur.id)}.html`;
        navigator.clipboard.writeText(url).then(() => showToast('Ссылка для Telegram скопирована!', 'success'));
    });

    document.getElementById('btn-make-tv-from-article')?.addEventListener('click', () => {
        syncCurrentArticleFromEditor();
        const sel = document.getElementById('tv-inst-import-article');
        if (sel) sel.value = String(activeArticleIdx);
        importArticleIntoTvInstruction();
        // Switch to TV Instructions tab
        document.querySelector('.nav-item[data-pane="pane-instructions"]')?.click();
    });

    // Video inline toggle
    document.getElementById('btn-toggle-video-field')?.addEventListener('click', () => {
        const row = document.getElementById('video-url-inline-row');
        if (!row) return;
        const show = row.style.display === 'none';
        row.style.display = show ? 'flex' : 'none';
        if (show) document.getElementById('article-video-input')?.focus();
    });

    // Live Preview
    document.getElementById('btn-preview-article')?.addEventListener('click', openLivePreview);
    document.getElementById('btn-close-preview')?.addEventListener('click', closeLivePreview);
    document.getElementById('preview-modal')?.addEventListener('click', (e) => {
        if (e.target.id === 'preview-modal') closeLivePreview();
    });
    document.querySelectorAll('.dev-btn').forEach(btn => {
        btn.addEventListener('click', () => {
            document.querySelectorAll('.dev-btn').forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            document.getElementById('preview-frame-device')?.classList.toggle('mobile', btn.dataset.device === 'mobile');
        });
    });

    // Search & Filters
    document.getElementById('articles-search')?.addEventListener('input', (e) => {
        articleSearchQuery = e.target.value.trim();
        renderArticlesList();
    });

    document.querySelectorAll('.filter-chip').forEach(chip => {
        chip.addEventListener('click', () => {
            document.querySelectorAll('.filter-chip').forEach(c => c.classList.remove('active'));
            chip.classList.add('active');
            articleFilterStatus = chip.dataset.filter;
            renderArticlesList();
        });
    });

    // Copy Link Chip
    document.getElementById('btn-copy-direct-link')?.addEventListener('click', () => {
        const cur = portalConfig.articles && portalConfig.articles[activeArticleIdx];
        if (!cur || !cur.id) return;
        const fullUrl = `${SITE_BASE_URL}/articles/${encodeURIComponent(cur.id)}.html`;
        navigator.clipboard.writeText(fullUrl)
            .then(() => showToast('Прямая ссылка скопирована!', 'success'))
            .catch(() => showToast(fullUrl, 'info'));
    });

    // Real-time Article Metadata Inputs
    const titleInput = document.getElementById('article-title-input');
    if (titleInput) {
        titleInput.addEventListener('input', () => {
            titleInput.style.height = 'auto';
            titleInput.style.height = titleInput.scrollHeight + 'px';
            const cur = portalConfig.articles && portalConfig.articles[activeArticleIdx];
            if (cur) {
                cur.title = titleInput.value.trim();
                const activeTitle = document.querySelector(`.article-item[data-idx="${activeArticleIdx}"] .item-title`);
                if (activeTitle) activeTitle.textContent = cur.title || 'Без названия';
                markUnsaved(cur.id);
            }
        });
    }

    ['article-date-input', 'article-category-input'].forEach(id => {
        document.getElementById(id)?.addEventListener('input', () => {
            const cur = portalConfig.articles && portalConfig.articles[activeArticleIdx];
            markUnsaved(cur ? cur.id : null);
        });
    });

    document.getElementById('article-video-input')?.addEventListener('input', (e) => {
        updateVideoBannerPreview(e.target.value.trim());
        const cur = portalConfig.articles && portalConfig.articles[activeArticleIdx];
        markUnsaved(cur ? cur.id : null);
    });

    document.getElementById('select-article-status')?.addEventListener('change', (e) => {
        const cur = portalConfig.articles && portalConfig.articles[activeArticleIdx];
        updateStatusPillStyle(e.target.value);
        if (cur) {
            cur.status = e.target.value;
            recomputePublishedPinning();
            markUnsaved(cur.id);
            renderArticlesList();
        }
    });

    // News, Products, Promo, Support, TV Instructions Events
    document.getElementById('btn-add-news')?.addEventListener('click', addNewsItem);
    document.getElementById('btn-add-product')?.addEventListener('click', addProductItem);

    document.getElementById('btn-add-tv-inst')?.addEventListener('click', () => {
        gatherTvInstructionEditor();
        if (!Array.isArray(portalConfig.instructions)) portalConfig.instructions = [];
        portalConfig.instructions.unshift({
            id: `inst-${Date.now()}`,
            title: 'Новая ТВ-инструкция',
            type: 'steps',
            videoUrl: '',
            steps: [{ id: `step-${Date.now()}`, title: 'Шаг 1', text: '', imageUrl: 'app_logo.png?v=2' }]
        });
        activeInstIdx = 0;
        markUnsaved();
        renderTvInstructionsPane();
    });

    document.getElementById('btn-import-from-article')?.addEventListener('click', importArticleIntoTvInstruction);

    ['promo-badge', 'promo-title', 'promo-text', 'promo-action', 'promo-link', 'promo-image'].forEach(id => {
        document.getElementById(id)?.addEventListener('input', () => {
            updatePromoLivePreview();
            markUnsaved();
        });
    });

    document.getElementById('btn-upload-promo-img')?.addEventListener('click', () => {
        pickAndUploadImageFile((repoPath) => {
            const inp = document.getElementById('promo-image');
            if (inp) inp.value = repoPath;
            updatePromoLivePreview();
            markUnsaved();
        });
    });

    document.querySelectorAll('#pane-news, #pane-products, #pane-support').forEach(pane => {
        pane.addEventListener('input', () => markUnsaved());
        pane.addEventListener('change', () => markUnsaved());
    });

    document.querySelectorAll('.btn-copy-site-link').forEach(btn => {
        btn.addEventListener('click', () => {
            const url = btn.dataset.url;
            if (url) {
                navigator.clipboard.writeText(url).then(() => showToast('Ссылка скопирована!', 'success'));
            }
        });
    });

    document.getElementById('btn-rebuild-all-html')?.addEventListener('click', rebuildAllStaticArticles);

    // Keyboard shortcut Ctrl+S / Cmd+S -> Publish!
    document.addEventListener('keydown', (e) => {
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
            e.preventDefault();
            if (activeGitHubToken) savePortalConfigToGitHub();
        }
    });

    // ======================================================================
    // Auth / Token Vault Flow (Compatible with tvshop_encrypted_token)
    // ======================================================================
    const loginModal = document.getElementById('login-modal');
    const setupView = document.getElementById('login-setup-view');
    const existingView = document.getElementById('login-existing-view');

    const savedEncrypted = localStorage.getItem('tvshop_encrypted_token');
    if (savedEncrypted) {
        if (existingView) existingView.style.display = 'block';
        if (setupView) setupView.style.display = 'none';
    } else {
        if (setupView) setupView.style.display = 'block';
        if (existingView) existingView.style.display = 'none';
    }
    if (loginModal) loginModal.style.display = 'flex';

    document.getElementById('btn-setup-save')?.addEventListener('click', async () => {
        const btn = document.getElementById('btn-setup-save');
        const token = (document.getElementById('setup-token')?.value || '').trim();
        const pass = (document.getElementById('setup-password')?.value || '').trim();
        const errorDiv = document.getElementById('setup-error');

        if (!token || !pass) {
            if (errorDiv) {
                errorDiv.textContent = 'Пожалуйста, введите токен GitHub и мастер-пароль';
                errorDiv.style.display = 'block';
            }
            return;
        }

        try {
            btn.disabled = true;
            btn.textContent = 'Проверка прав токена...';
            if (errorDiv) errorDiv.style.display = 'none';

            const isValid = await verifyGitHubToken(token);
            if (!isValid) throw new Error('У токена нет прав записи (repo) в этот репозиторий.');

            const encrypted = await encryptToken(token, pass);
            localStorage.setItem('tvshop_encrypted_token', JSON.stringify(encrypted));
            activeGitHubToken = token;

            if (loginModal) loginModal.style.display = 'none';
            await loadPortalConfigFromGitHub();
        } catch (err) {
            if (errorDiv) {
                errorDiv.textContent = err.message;
                errorDiv.style.display = 'block';
            }
        } finally {
            btn.disabled = false;
            btn.textContent = 'Войти в студию';
        }
    });

    const btnLoginUnlock = document.getElementById('btn-login-unlock');
    const loginPassInput = document.getElementById('login-password');
    if (btnLoginUnlock && loginPassInput) {
        const doUnlock = async () => {
            const pass = loginPassInput.value.trim();
            const errorDiv = document.getElementById('login-error');
            if (!pass) return;

            try {
                btnLoginUnlock.disabled = true;
                btnLoginUnlock.textContent = 'Расшифровка...';
                if (errorDiv) errorDiv.style.display = 'none';

                const encryptedPayload = JSON.parse(localStorage.getItem('tvshop_encrypted_token'));
                const token = await decryptToken(encryptedPayload, pass);
                activeGitHubToken = token;

                if (loginModal) loginModal.style.display = 'none';
                await loadPortalConfigFromGitHub();
            } catch (err) {
                if (errorDiv) {
                    errorDiv.textContent = 'Неверный мастер-пароль!';
                    errorDiv.style.display = 'block';
                }
            } finally {
                btnLoginUnlock.disabled = false;
                btnLoginUnlock.textContent = 'Разблокировать';
            }
        };

        btnLoginUnlock.addEventListener('click', doUnlock);
        loginPassInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') doUnlock();
        });
    }

    const resetTokenFlow = () => {
        if (confirm('Сбросить сохранённый ключ GitHub и ввести новый?')) {
            localStorage.removeItem('tvshop_encrypted_token');
            activeGitHubToken = null;
            if (setupView) setupView.style.display = 'block';
            if (existingView) existingView.style.display = 'none';
            if (loginModal) loginModal.style.display = 'flex';
        }
    };

    document.getElementById('btn-reset-key')?.addEventListener('click', resetTokenFlow);
    document.getElementById('btn-logout')?.addEventListener('click', resetTokenFlow);
});
