/**
 * TV SHOP Cloud Studio - TipTap (ProseMirror) Editor Engine
 * Notion / Telegra.ph WYSIWYG Experience with 1:1 Site Typography
 */

import { Editor, Extension, Mark, Node, mergeAttributes } from 'https://cdn.jsdelivr.net/npm/@tiptap/core@2.27.3/+esm';
import StarterKit from 'https://cdn.jsdelivr.net/npm/@tiptap/starter-kit@2.27.3/+esm';
import Underline from 'https://cdn.jsdelivr.net/npm/@tiptap/extension-underline@2.27.3/+esm';
import Link from 'https://cdn.jsdelivr.net/npm/@tiptap/extension-link@2.27.3/+esm';
import Highlight from 'https://cdn.jsdelivr.net/npm/@tiptap/extension-highlight@2.27.3/+esm';
import Placeholder from 'https://cdn.jsdelivr.net/npm/@tiptap/extension-placeholder@2.27.3/+esm';
import TaskList from 'https://cdn.jsdelivr.net/npm/@tiptap/extension-task-list@2.27.3/+esm';
import TaskItem from 'https://cdn.jsdelivr.net/npm/@tiptap/extension-task-item@2.27.3/+esm';
import Table from 'https://cdn.jsdelivr.net/npm/@tiptap/extension-table@2.27.3/+esm';
import TableRow from 'https://cdn.jsdelivr.net/npm/@tiptap/extension-table-row@2.27.3/+esm';
import TableHeader from 'https://cdn.jsdelivr.net/npm/@tiptap/extension-table-header@2.27.3/+esm';
import TableCell from 'https://cdn.jsdelivr.net/npm/@tiptap/extension-table-cell@2.27.3/+esm';
import ListItem from 'https://cdn.jsdelivr.net/npm/@tiptap/extension-list-item@2.27.3/+esm';
import { Plugin, PluginKey } from 'https://cdn.jsdelivr.net/npm/@tiptap/pm@2.27.2/state/+esm';

const GITHUB_RAW_BASE = 'https://raw.githubusercontent.com/tvshopru/sup.tvshop/main/';

// Shared in-memory cache mapping repo paths ('img/...') or pending IDs -> local blob/data URLs
export const localImageCache = new Map();
const failedFilesCache = new Map();
const pendingUploads = new Set();

export function resolveEditorImageSrc(src) {
    if (!src) return '';
    if (localImageCache.has(src)) {
        return localImageCache.get(src);
    }
    return src;
}

export function cleanRepoImagePath(src) {
    if (!src) return '';
    let s = String(src).trim();
    s = s.replace(/^https?:\/\/raw\.githubusercontent\.com\/[^/]+\/[^/]+\/[^/]+\/(img\/[^\s"'?]+).*$/i, '$1');
    s = s.replace(/^https?:\/\/[^/]+\/(?:[^/]+\/)?(img\/[^\s"']+)$/i, '$1');
    s = s.replace(/^\.\/(img\/)/i, '$1');
    return s;
}

export function normalizeVideoEmbedUrl(rawUrl) {
    const url = (rawUrl || '').trim();
    if (!url) return '';

    // YouTube watch / short / shorts
    let m = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/shorts\/|youtube\.com\/embed\/)([a-zA-Z0-9_-]{6,})/i);
    if (m && m[1]) {
        return `https://www.youtube.com/embed/${m[1]}`;
    }

    // Rutube video / embed
    m = url.match(/rutube\.ru\/(?:video|play\/embed)\/([a-f0-9]{16,})/i);
    if (m && m[1]) {
        return `https://rutube.ru/play/embed/${m[1]}/`;
    }

    return url;
}

function escapeAttr(str) {
    return String(str || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function getButtonIconSvg(url, style) {
    url = url || '';
    style = style || 'primary';
    if (url.includes('t.me') || url.includes('telegram') || style === 'telegram') {
        return '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm4.64 6.8c-.15 1.58-.8 5.42-1.13 7.19-.14.75-.42 1-.68 1.03-.58.05-1.02-.38-1.58-.75-.88-.58-1.38-.94-2.23-1.5-.99-.65-.35-1.01.22-1.59.15-.15 2.71-2.48 2.76-2.69a.2.2 0 00-.05-.18c-.06-.05-.14-.03-.21-.02-.09.02-1.49.95-4.22 2.79-.4.27-.76.41-1.08.4-.36-.01-1.04-.2-1.55-.37-.63-.2-1.12-.31-1.08-.66.02-.18.27-.36.74-.55 2.92-1.27 4.86-2.11 5.83-2.51 2.78-1.16 3.35-1.36 3.73-1.36.08 0 .27.02.39.12.1.08.13.19.14.27-.01.06.01.24 0 .37z"/></svg>';
    }
    if (url.match(/\.(apk|zip|rar|m3u|m3u8|pdf)$/i) || style === 'success') {
        return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>';
    }
    if (url.includes('article')) {
        return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>';
    }
    return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>';
}

// ==========================================================================
// 1. Custom TipTap Marks & Nodes matching css/article.css 1:1
// ==========================================================================

/**
 * Custom ListItem allowing paragraphs + images/alerts/sublists inside any numbered/bullet step
 */
const CustomListItem = ListItem.extend({
    content: 'paragraph block*',
    parseHTML() {
        return [
            { tag: 'li:not(.article-checklist-item):not([data-type="taskItem"])' }
        ];
    }
});

/**
 * Legacy TaskItem compatibility parser (reads both TipTap taskItem & legacy .article-checklist-item)
 */
const CustomTaskItem = TaskItem.extend({
    parseHTML() {
        return [
            {
                tag: 'li[data-type="taskItem"]',
                getAttrs: (dom) => ({
                    checked: dom.getAttribute('data-checked') === 'true'
                })
            },
            {
                tag: 'li.article-checklist-item',
                getAttrs: (dom) => ({
                    checked: dom.classList.contains('checked')
                }),
                contentElement: (dom) => {
                    const clone = dom.cloneNode(true);
                    clone.querySelectorAll('.checklist-box').forEach(el => el.remove());
                    if (!clone.querySelector('p')) {
                        const p = document.createElement('p');
                        p.innerHTML = clone.innerHTML.trim();
                        clone.innerHTML = '';
                        clone.appendChild(p);
                    }
                    return clone;
                }
            }
        ];
    }
});

/**
 * Keeps sequential <ol start="N"> numbering continuous across top-level photos/blocks
 */
const ContinuousOrderedListPlugin = Extension.create({
    name: 'continuousOrderedList',
    addProseMirrorPlugins() {
        return [
            new Plugin({
                key: new PluginKey('continuousOrderedList'),
                appendTransaction(transactions, oldState, newState) {
                    const docChanged = transactions.some(tr => tr.docChanged);
                    if (!docChanged) return null;

                    let runningIndex = 1;
                    let tr = null;

                    newState.doc.forEach((node, pos) => {
                        if (node.type.name === 'orderedList') {
                            if (node.attrs.start !== runningIndex) {
                                if (!tr) tr = newState.tr;
                                tr.setNodeMarkup(pos, undefined, { ...node.attrs, start: runningIndex });
                            }
                            runningIndex += Math.max(1, node.childCount);
                        }
                    });

                    if (tr && tr.steps.length > 0) {
                        tr.setMeta('addToHistory', false);
                        return tr;
                    }
                    return null;
                }
            })
        ];
    }
});

/**
 * Inline TV Remote Control Key (<kbd class="tv-remote-key">OK</kbd>)
 */
const RemoteKeyMark = Mark.create({
    name: 'remoteKey',
    inclusive: false,
    parseHTML() {
        return [
            { tag: 'kbd.tv-remote-key' },
            { tag: 'kbd' }
        ];
    },
    renderHTML({ HTMLAttributes }) {
        return ['kbd', mergeAttributes(HTMLAttributes, { class: 'tv-remote-key' }), 0];
    },
    addCommands() {
        return {
            toggleRemoteKey: () => ({ commands }) => commands.toggleMark(this.name)
        };
    }
});

/**
 * Important / Alert Callout Card (.article-alert-card)
 */
const AlertCard = Node.create({
    name: 'alertCard',
    group: 'block',
    content: 'block+',
    defining: true,

    addAttributes() {
        return {
            title: { default: 'Важно' }
        };
    },

    parseHTML() {
        return [
            {
                tag: 'div.article-alert-card',
                getAttrs: (dom) => {
                    const strongEl = dom.querySelector('.article-alert-header strong, .article-alert-header b');
                    return { title: strongEl ? strongEl.textContent.trim() : 'Важно' };
                },
                contentElement: (dom) => {
                    const body = dom.querySelector('.article-alert-body');
                    const target = body ? body.cloneNode(true) : dom.cloneNode(true);
                    if (!body) {
                        target.querySelectorAll('.article-alert-header').forEach(el => el.remove());
                    }
                    if (!target.querySelector('p, ul, ol, h2, h3')) {
                        const p = document.createElement('p');
                        p.innerHTML = target.innerHTML.trim();
                        target.innerHTML = '';
                        target.appendChild(p);
                    }
                    return target;
                }
            },
            {
                tag: 'div.tg-highlight-box, div.cdx-warning',
                getAttrs: (dom) => {
                    const tEl = dom.querySelector('.cdx-warning__title, strong, b');
                    return { title: tEl ? tEl.textContent.trim() : 'Важно' };
                },
                contentElement: (dom) => {
                    const msg = dom.querySelector('.cdx-warning__message');
                    const target = msg ? msg.cloneNode(true) : dom.cloneNode(true);
                    if (!msg) {
                        target.querySelectorAll('.cdx-warning__title').forEach(el => el.remove());
                    }
                    if (!target.querySelector('p, ul, ol')) {
                        const p = document.createElement('p');
                        p.innerHTML = target.innerHTML.trim();
                        target.innerHTML = '';
                        target.appendChild(p);
                    }
                    return target;
                }
            }
        ];
    },

    renderHTML({ node }) {
        return [
            'div',
            { class: 'article-alert-card' },
            [
                'div',
                { class: 'article-alert-header' },
                ['span', { class: 'article-alert-icon' }, '⚠️'],
                ['strong', {}, node.attrs.title || 'Важно']
            ],
            ['div', { class: 'article-alert-body' }, 0]
        ];
    },

    addNodeView() {
        return ({ node, getPos, editor }) => {
            const dom = document.createElement('div');
            dom.className = 'article-alert-card ed-alert-card';

            const header = document.createElement('div');
            header.className = 'article-alert-header';
            header.contentEditable = 'false';

            const icon = document.createElement('span');
            icon.className = 'article-alert-icon';
            icon.textContent = '⚠️';

            const titleInput = document.createElement('input');
            titleInput.type = 'text';
            titleInput.className = 'ed-ghost-title-input';
            titleInput.value = node.attrs.title || 'Важно';
            titleInput.placeholder = 'Заголовок плашки...';

            titleInput.addEventListener('input', () => {
                if (typeof getPos === 'function') {
                    const pos = getPos();
                    if (typeof pos === 'number') {
                        editor.view.dispatch(
                            editor.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, title: titleInput.value })
                        );
                    }
                }
            });

            const delBtn = document.createElement('button');
            delBtn.type = 'button';
            delBtn.className = 'ed-block-corner-del';
            delBtn.title = 'Удалить блок';
            delBtn.innerHTML = '✕';
            delBtn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                if (typeof getPos === 'function') {
                    const pos = getPos();
                    if (typeof pos === 'number') {
                        editor.chain().focus().deleteRange({ from: pos, to: pos + node.nodeSize }).run();
                    }
                }
            });

            header.appendChild(icon);
            header.appendChild(titleInput);
            header.appendChild(delBtn);

            const contentDOM = document.createElement('div');
            contentDOM.className = 'article-alert-body';

            dom.appendChild(header);
            dom.appendChild(contentDOM);

            return {
                dom,
                contentDOM,
                update(updatedNode) {
                    if (updatedNode.type.name !== 'alertCard') return false;
                    node = updatedNode;
                    if (document.activeElement !== titleInput && titleInput.value !== (updatedNode.attrs.title || '')) {
                        titleInput.value = updatedNode.attrs.title || '';
                    }
                    return true;
                },
                stopEvent(event) {
                    return header.contains(event.target);
                },
                ignoreMutation(mutation) {
                    return !contentDOM.contains(mutation.target);
                }
            };
        };
    }
});

/**
 * Quote Callout Card (.article-quote-block) with borderless optional <cite>
 */
const QuoteCard = Node.create({
    name: 'blockquote',
    group: 'block',
    content: 'block+',
    defining: true,

    addAttributes() {
        return {
            cite: { default: '' }
        };
    },

    parseHTML() {
        return [
            {
                tag: 'blockquote',
                getAttrs: (dom) => {
                    const citeEl = dom.querySelector('cite');
                    return { cite: citeEl ? citeEl.textContent.trim() : '' };
                },
                contentElement: (dom) => {
                    const qb = dom.querySelector('.quote-body');
                    if (qb) return qb;
                    const clone = dom.cloneNode(true);
                    clone.querySelectorAll('cite').forEach(el => el.remove());
                    if (!clone.querySelector('p, ul, ol, h2, h3') && clone.textContent.trim()) {
                        const p = document.createElement('p');
                        p.innerHTML = clone.innerHTML.trim();
                        clone.innerHTML = '';
                        clone.appendChild(p);
                    }
                    return clone;
                }
            }
        ];
    },

    renderHTML({ node }) {
        const cite = (node.attrs.cite || '').trim();
        if (cite) {
            return [
                'blockquote',
                { class: 'article-quote-block' },
                ['div', { class: 'quote-body' }, 0],
                ['cite', {}, cite]
            ];
        }
        return ['blockquote', { class: 'article-quote-block' }, 0];
    },

    addNodeView() {
        return ({ node, getPos, editor }) => {
            const dom = document.createElement('blockquote');
            dom.className = 'article-quote-block ed-quote-card';

            const contentDOM = document.createElement('div');
            contentDOM.className = 'quote-body';

            const citeWrap = document.createElement('div');
            citeWrap.className = 'ed-quote-cite-wrap';
            citeWrap.contentEditable = 'false';

            const citeInput = document.createElement('input');
            citeInput.type = 'text';
            citeInput.className = 'ed-ghost-cite-input';
            citeInput.value = node.attrs.cite || '';
            citeInput.placeholder = 'Автор или пояснение (необязательно)';

            citeInput.addEventListener('input', () => {
                if (typeof getPos === 'function') {
                    const pos = getPos();
                    if (typeof pos === 'number') {
                        editor.view.dispatch(
                            editor.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, cite: citeInput.value })
                        );
                    }
                }
            });

            const delBtn = document.createElement('button');
            delBtn.type = 'button';
            delBtn.className = 'ed-block-corner-del';
            delBtn.title = 'Удалить цитату';
            delBtn.innerHTML = '✕';
            delBtn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                if (typeof getPos === 'function') {
                    const pos = getPos();
                    if (typeof pos === 'number') {
                        editor.chain().focus().deleteRange({ from: pos, to: pos + node.nodeSize }).run();
                    }
                }
            });

            citeWrap.appendChild(citeInput);
            dom.appendChild(delBtn);
            dom.appendChild(contentDOM);
            dom.appendChild(citeWrap);

            return {
                dom,
                contentDOM,
                update(updatedNode) {
                    if (updatedNode.type.name !== 'blockquote') return false;
                    node = updatedNode;
                    if (document.activeElement !== citeInput && citeInput.value !== (updatedNode.attrs.cite || '')) {
                        citeInput.value = updatedNode.attrs.cite || '';
                    }
                    return true;
                },
                stopEvent(event) {
                    return citeWrap.contains(event.target) || event.target === delBtn;
                },
                ignoreMutation(mutation) {
                    return !contentDOM.contains(mutation.target);
                }
            };
        };
    }
});

/**
 * Image Figure Node with Instant Local Preview + GitHub Raw Fallback + Caption + Hover Toolbar
 */
const ImageFigure = Node.create({
    name: 'imageFigure',
    group: 'block',
    atom: true,
    draggable: true,

    addAttributes() {
        return {
            src: { default: '' },
            alt: { default: '' },
            caption: { default: '' },
            withBorder: { default: false },
            stretched: { default: false },
            uploadId: { default: null },
            uploadStatus: { default: null } // null | 'uploading' | 'error' | 'done'
        };
    },

    parseHTML() {
        return [
            {
                tag: 'figure.article-image-figure, div.article-image-figure, figure',
                getAttrs: (dom) => {
                    const img = dom.querySelector('img');
                    if (!img) return false;
                    const cap = dom.querySelector('figcaption, .article-image-caption');
                    return {
                        src: cleanRepoImagePath(img.getAttribute('src') || ''),
                        alt: img.getAttribute('alt') || '',
                        caption: cap ? cap.textContent.trim() : (img.getAttribute('alt') || ''),
                        withBorder: dom.classList.contains('img-bordered'),
                        stretched: dom.classList.contains('img-stretched')
                    };
                }
            },
            {
                tag: 'img[src]',
                getAttrs: (dom) => ({
                    src: cleanRepoImagePath(dom.getAttribute('src') || ''),
                    alt: dom.getAttribute('alt') || '',
                    caption: dom.getAttribute('alt') || ''
                })
            }
        ];
    },

    renderHTML({ node }) {
        const classes = ['article-image-figure'];
        if (node.attrs.withBorder) classes.push('img-bordered');
        if (node.attrs.stretched) classes.push('img-stretched');

        const cleanSrc = cleanRepoImagePath(node.attrs.src);
        const capText = (node.attrs.caption || '').trim();
        const imgAttrs = {
            src: cleanSrc,
            alt: capText || node.attrs.alt || '',
            loading: 'lazy'
        };

        if (capText) {
            return [
                'figure',
                { class: classes.join(' ') },
                ['img', imgAttrs],
                ['figcaption', { class: 'article-image-caption' }, capText]
            ];
        }
        return ['figure', { class: classes.join(' ') }, ['img', imgAttrs]];
    },

    addNodeView() {
        return ({ node, getPos, editor }) => {
            const figure = document.createElement('figure');
            figure.className = 'article-image-figure ed-image-figure';

            const imgStage = document.createElement('div');
            imgStage.className = 'ed-image-stage';

            const img = document.createElement('img');
            img.loading = 'lazy';

            const statusPill = document.createElement('div');
            statusPill.className = 'ed-upload-pill';

            const toolbar = document.createElement('div');
            toolbar.className = 'ed-img-toolbar';
            toolbar.innerHTML = `
                <button type="button" class="ed-img-tool-btn" data-act="border" title="Рамка вокруг фото">Рамка</button>
                <button type="button" class="ed-img-tool-btn" data-act="stretch" title="Растянуть по ширине">Шире</button>
                <button type="button" class="ed-img-tool-btn" data-act="replace" title="Заменить фото">Заменить</button>
                <button type="button" class="ed-img-tool-btn is-danger" data-act="delete" title="Удалить фото">Удалить</button>
            `;

            const captionInput = document.createElement('input');
            captionInput.type = 'text';
            captionInput.className = 'ed-image-caption-input';
            captionInput.placeholder = 'Подпись к фото (необязательно)';

            const updateDomFromAttrs = (attrs) => {
                figure.classList.toggle('img-bordered', !!attrs.withBorder);
                figure.classList.toggle('img-stretched', !!attrs.stretched);

                toolbar.querySelector('[data-act="border"]').classList.toggle('is-active', !!attrs.withBorder);
                toolbar.querySelector('[data-act="stretch"]').classList.toggle('is-active', !!attrs.stretched);

                if (document.activeElement !== captionInput) {
                    captionInput.value = attrs.caption || '';
                }
                figure.classList.toggle('has-caption', !!(attrs.caption && attrs.caption.trim()));

                // Resolve display source: local memory cache first (0ms, no 404), then direct path, with GitHub raw fallback
                const rawSrc = attrs.src || '';
                const cachedUrl = localImageCache.get(rawSrc) || (attrs.uploadId && localImageCache.get(attrs.uploadId));
                const targetDisplay = cachedUrl || rawSrc;

                if (targetDisplay && img.dataset.boundKey !== rawSrc + '|' + (cachedUrl ? 'cached' : 'net')) {
                    img.dataset.boundKey = rawSrc + '|' + (cachedUrl ? 'cached' : 'net');
                    img.dataset.fallbackTried = '0';
                    img.src = targetDisplay;
                }

                // Upload status pill
                if (attrs.uploadStatus === 'uploading') {
                    statusPill.style.display = 'inline-flex';
                    statusPill.className = 'ed-upload-pill is-uploading';
                    statusPill.innerHTML = '<span class="ed-mini-spinner"></span><span>Сохранение в GitHub...</span>';
                } else if (attrs.uploadStatus === 'error') {
                    statusPill.style.display = 'inline-flex';
                    statusPill.className = 'ed-upload-pill is-error';
                    statusPill.innerHTML = '<span>Ошибка загрузки</span><button type="button" class="ed-retry-btn">Повторить</button>';
                    const retryBtn = statusPill.querySelector('.ed-retry-btn');
                    if (retryBtn) {
                        retryBtn.addEventListener('click', (e) => {
                            e.stopPropagation();
                            const f = failedFilesCache.get(attrs.uploadId);
                            if (f && typeof editor.options._onRetryImageUpload === 'function') {
                                editor.options._onRetryImageUpload(attrs.uploadId, f, getPos);
                            }
                        });
                    }
                } else if (attrs.uploadStatus === 'done') {
                    statusPill.style.display = 'inline-flex';
                    statusPill.className = 'ed-upload-pill is-done';
                    statusPill.innerHTML = '<span>✓ Сохранено</span>';
                    setTimeout(() => {
                        statusPill.style.display = 'none';
                    }, 2200);
                } else {
                    statusPill.style.display = 'none';
                }
            };

            img.addEventListener('error', () => {
                const clean = cleanRepoImagePath(node.attrs.src || '');
                if (clean && clean.startsWith('img/') && img.dataset.fallbackTried !== '1') {
                    img.dataset.fallbackTried = '1';
                    img.src = GITHUB_RAW_BASE + encodeURI(clean);
                }
            });

            toolbar.addEventListener('click', (e) => {
                const btn = e.target.closest('.ed-img-tool-btn');
                if (!btn || typeof getPos !== 'function') return;
                e.preventDefault();
                e.stopPropagation();

                const pos = getPos();
                if (typeof pos !== 'number') return;
                const act = btn.dataset.act;

                if (act === 'border') {
                    editor.view.dispatch(
                        editor.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, withBorder: !node.attrs.withBorder })
                    );
                } else if (act === 'stretch') {
                    editor.view.dispatch(
                        editor.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, stretched: !node.attrs.stretched })
                    );
                } else if (act === 'delete') {
                    editor.chain().focus().deleteRange({ from: pos, to: pos + node.nodeSize }).run();
                } else if (act === 'replace') {
                    if (typeof editor.options._onTriggerReplaceImage === 'function') {
                        editor.options._onTriggerReplaceImage(pos);
                    }
                }
            });

            captionInput.addEventListener('input', () => {
                if (typeof getPos === 'function') {
                    const pos = getPos();
                    if (typeof pos === 'number') {
                        editor.view.dispatch(
                            editor.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, caption: captionInput.value })
                        );
                    }
                }
            });

            imgStage.appendChild(img);
            imgStage.appendChild(statusPill);
            imgStage.appendChild(toolbar);
            figure.appendChild(imgStage);
            figure.appendChild(captionInput);

            updateDomFromAttrs(node.attrs);

            return {
                dom: figure,
                update(updatedNode) {
                    if (updatedNode.type.name !== 'imageFigure') return false;
                    node = updatedNode;
                    updateDomFromAttrs(updatedNode.attrs);
                    return true;
                },
                stopEvent(event) {
                    return toolbar.contains(event.target) || event.target === captionInput || statusPill.contains(event.target);
                }
            };
        };
    }
});

/**
 * Interactive CTA Link Button Node (.article-btn-wrapper > a.article-btn-cta)
 */
const LinkButtonNode = Node.create({
    name: 'linkButton',
    group: 'block',
    atom: true,
    draggable: true,

    addAttributes() {
        return {
            text: { default: 'Кнопка действия' },
            link: { default: 'https://t.me/android_tv_shop' },
            style: { default: 'primary' }
        };
    },

    parseHTML() {
        return [
            {
                tag: 'div.article-btn-wrapper',
                getAttrs: (dom) => {
                    const a = dom.querySelector('a.article-btn-cta, a');
                    if (!a) return false;
                    let style = 'primary';
                    for (const s of ['primary', 'success', 'telegram', 'amber', 'outline']) {
                        if (a.classList.contains('btn-' + s)) { style = s; break; }
                    }
                    const span = a.querySelector('span');
                    return {
                        text: (span ? span.textContent : a.textContent || 'Перейти').trim(),
                        link: a.getAttribute('href') || 'https://',
                        style
                    };
                }
            }
        ];
    },

    renderHTML({ node }) {
        const text = node.attrs.text || 'Перейти';
        const link = node.attrs.link || '#';
        const style = node.attrs.style || 'primary';
        const isExternal = !link.startsWith('#');
        const attrs = {
            href: link,
            class: `article-btn-cta btn-${style}`
        };
        if (isExternal) {
            attrs.target = '_blank';
            attrs.rel = 'noopener noreferrer';
        }
        return [
            'div',
            { class: 'article-btn-wrapper' },
            ['a', attrs, ['span', {}, text]]
        ];
    },

    addNodeView() {
        return ({ node, getPos, editor }) => {
            const wrapper = document.createElement('div');
            wrapper.className = 'article-btn-wrapper ed-btn-block-wrapper';

            const btnEl = document.createElement('button');
            btnEl.type = 'button';
            btnEl.title = 'Нажмите, чтобы настроить кнопку';

            const popover = document.createElement('div');
            popover.className = 'ed-btn-floating-popover';

            let isOpen = false;

            const renderBtn = (attrs) => {
                btnEl.className = `article-btn-cta btn-${attrs.style || 'primary'}`;
                btnEl.innerHTML = `${getButtonIconSvg(attrs.link, attrs.style)}<span>${escapeAttr(attrs.text || 'Кнопка')}</span><span class="ed-btn-gear" title="Настроить">⚙️</span>`;
            };

            const commitAttrs = (patch) => {
                if (typeof getPos !== 'function') return;
                const pos = getPos();
                if (typeof pos !== 'number') return;
                const next = { ...node.attrs, ...patch };
                editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, undefined, next));
            };

            const buildPopoverContent = () => {
                const articlesGetter = editor.options._getArticlesList;
                const articles = typeof articlesGetter === 'function' ? articlesGetter() : [];
                const artOptions = articles
                    .filter(a => a && a.id)
                    .map(a => `<option value="https://tvshopru.github.io/sup.tvshop/articles/${encodeURIComponent(a.id)}.html">${escapeAttr(a.title || a.id)}</option>`)
                    .join('');

                popover.innerHTML = `
                    <div class="ed-popover-header">
                        <div class="ed-popover-title">🔘 Настройка кнопки</div>
                        <button type="button" class="ed-popover-close" title="Закрыть">✕</button>
                    </div>
                    <div class="ed-popover-field">
                        <label class="ed-popover-label">Текст на кнопке</label>
                        <input type="text" class="ed-popover-input ed-btn-text" value="${escapeAttr(node.attrs.text)}" placeholder="Например: Скачать приложение">
                    </div>
                    <div class="ed-popover-field">
                        <label class="ed-popover-label">Ссылка (URL)</label>
                        <input type="text" class="ed-popover-input ed-btn-link" value="${escapeAttr(node.attrs.link)}" placeholder="https://...">
                    </div>
                    ${artOptions ? `
                    <div class="ed-popover-field">
                        <label class="ed-popover-label">Или выбрать статью сайта</label>
                        <select class="ed-popover-input ed-btn-art-pick">
                            <option value="">— Выбрать инструкцию —</option>
                            ${artOptions}
                        </select>
                    </div>` : ''}
                    <div class="ed-popover-presets">
                        <button type="button" class="ed-popover-preset-btn" data-p="tg">✈️ Канал @android_tv_shop</button>
                        <button type="button" class="ed-popover-preset-btn" data-p="sup">💬 Поддержка @VladOpl</button>
                    </div>
                    <div class="ed-popover-label">Стиль кнопки</div>
                    <div class="ed-popover-styles">
                        ${[
                            ['primary', '🔵 Синяя'],
                            ['success', '🟢 Скачать'],
                            ['telegram', '✈️ Telegram'],
                            ['amber', '🟠 Важно'],
                            ['outline', '⚪ Контур']
                        ].map(([k, lbl]) => `<button type="button" class="ed-popover-style-btn ${node.attrs.style === k ? 'is-active' : ''}" data-s="${k}">${lbl}</button>`).join('')}
                    </div>
                    <div class="ed-popover-actions" style="justify-content:space-between;">
                        <button type="button" class="ed-popover-del-btn">🗑 Удалить</button>
                        <button type="button" class="ed-popover-done-btn">Готово</button>
                    </div>
                `;

                const tInp = popover.querySelector('.ed-btn-text');
                const lInp = popover.querySelector('.ed-btn-link');
                const aSel = popover.querySelector('.ed-btn-art-pick');

                tInp.addEventListener('input', () => commitAttrs({ text: tInp.value }));
                lInp.addEventListener('input', () => commitAttrs({ link: lInp.value }));
                if (aSel) {
                    aSel.addEventListener('change', () => {
                        if (!aSel.value) return;
                        lInp.value = aSel.value;
                        const optText = aSel.options[aSel.selectedIndex]?.textContent || '';
                        const patch = { link: aSel.value };
                        if (!tInp.value || tInp.value === 'Кнопка действия') {
                            patch.text = `Открыть: ${optText}`;
                            tInp.value = patch.text;
                        }
                        commitAttrs(patch);
                    });
                }

                popover.querySelector('[data-p="tg"]').addEventListener('click', () => {
                    lInp.value = 'https://t.me/android_tv_shop';
                    if (!tInp.value || tInp.value === 'Кнопка действия') tInp.value = 'Канал TV SHOP в Telegram';
                    commitAttrs({ link: lInp.value, text: tInp.value, style: 'telegram' });
                    syncStyleActive('telegram');
                });
                popover.querySelector('[data-p="sup"]').addEventListener('click', () => {
                    lInp.value = 'https://t.me/VladOpl';
                    if (!tInp.value || tInp.value === 'Кнопка действия') tInp.value = 'Написать в техподдержку';
                    commitAttrs({ link: lInp.value, text: tInp.value, style: 'telegram' });
                    syncStyleActive('telegram');
                });

                const syncStyleActive = (sk) => {
                    popover.querySelectorAll('.ed-popover-style-btn').forEach(b => b.classList.toggle('is-active', b.dataset.s === sk));
                };

                popover.querySelectorAll('.ed-popover-style-btn').forEach(b => {
                    b.addEventListener('click', () => {
                        commitAttrs({ style: b.dataset.s });
                        syncStyleActive(b.dataset.s);
                    });
                });

                popover.querySelector('.ed-popover-del-btn').addEventListener('click', () => {
                    closePop();
                    if (typeof getPos === 'function') {
                        const pos = getPos();
                        if (typeof pos === 'number') {
                            editor.chain().focus().deleteRange({ from: pos, to: pos + node.nodeSize }).run();
                        }
                    }
                });

                popover.querySelector('.ed-popover-close').addEventListener('click', closePop);
                popover.querySelector('.ed-popover-done-btn').addEventListener('click', closePop);
            };

            const onDocDown = (e) => {
                if (!wrapper.contains(e.target)) closePop();
            };

            const openPop = () => {
                document.querySelectorAll('.ed-btn-floating-popover.is-open').forEach(p => p.classList.remove('is-open'));
                buildPopoverContent();
                const rect = btnEl.getBoundingClientRect();
                popover.classList.toggle('popover-below', rect.top < 320);
                popover.classList.add('is-open');
                isOpen = true;
                setTimeout(() => document.addEventListener('mousedown', onDocDown), 10);
                const inp = popover.querySelector('.ed-btn-text');
                if (inp) setTimeout(() => inp.focus(), 40);
            };

            const closePop = () => {
                popover.classList.remove('is-open');
                isOpen = false;
                document.removeEventListener('mousedown', onDocDown);
            };

            btnEl.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                if (popover.classList.contains('is-open')) closePop(); else openPop();
            });

            renderBtn(node.attrs);
            wrapper.appendChild(btnEl);
            wrapper.appendChild(popover);

            return {
                dom: wrapper,
                update(updatedNode) {
                    if (updatedNode.type.name !== 'linkButton') return false;
                    node = updatedNode;
                    renderBtn(updatedNode.attrs);
                    return true;
                },
                stopEvent(event) {
                    return wrapper.contains(event.target);
                },
                destroy() {
                    document.removeEventListener('mousedown', onDocDown);
                }
            };
        };
    }
});

/**
 * Video Embed Node (YouTube / Rutube)
 */
const VideoEmbedNode = Node.create({
    name: 'videoEmbed',
    group: 'block',
    atom: true,
    draggable: true,

    addAttributes() {
        return {
            src: { default: '' },
            caption: { default: '' }
        };
    },

    parseHTML() {
        return [
            {
                tag: 'div.article-embed-wrapper',
                getAttrs: (dom) => {
                    const iframe = dom.querySelector('iframe');
                    const cap = dom.querySelector('.article-embed-caption');
                    return {
                        src: iframe ? (iframe.getAttribute('src') || '') : '',
                        caption: cap ? cap.textContent.trim() : ''
                    };
                }
            },
            {
                tag: 'iframe[src]',
                getAttrs: (dom) => ({
                    src: dom.getAttribute('src') || ''
                })
            }
        ];
    },

    renderHTML({ node }) {
        const embedUrl = normalizeVideoEmbedUrl(node.attrs.src);
        const cap = (node.attrs.caption || '').trim();
        const children = [
            [
                'div',
                { class: 'article-embed-responsive' },
                ['iframe', { src: embedUrl, frameborder: '0', allowfullscreen: 'true', loading: 'lazy' }]
            ]
        ];
        if (cap) {
            children.push(['div', { class: 'article-embed-caption' }, cap]);
        }
        return ['div', { class: 'article-embed-wrapper' }, ...children];
    },

    addNodeView() {
        return ({ node, getPos, editor }) => {
            const wrap = document.createElement('div');
            wrap.className = 'article-embed-wrapper ed-embed-card';

            const bar = document.createElement('div');
            bar.className = 'ed-embed-bar';
            bar.innerHTML = `
                <span class="ed-embed-icon">▶️</span>
                <input type="url" class="ed-embed-url-input" placeholder="Вставьте ссылку YouTube или Rutube..." value="${escapeAttr(node.attrs.src)}">
                <button type="button" class="ed-embed-del-btn" title="Удалить видео">✕</button>
            `;

            const playerWrap = document.createElement('div');
            playerWrap.className = 'article-embed-responsive';

            const emptyHint = document.createElement('div');
            emptyHint.className = 'ed-embed-empty';
            emptyHint.textContent = 'Вставьте ссылку на видео YouTube или Rutube выше, чтобы появился плеер';

            const urlInput = bar.querySelector('.ed-embed-url-input');
            const delBtn = bar.querySelector('.ed-embed-del-btn');

            const syncPlayer = (srcUrl) => {
                const embed = normalizeVideoEmbedUrl(srcUrl);
                if (embed && /^https?:\/\//i.test(embed)) {
                    playerWrap.style.display = 'block';
                    emptyHint.style.display = 'none';
                    if (playerWrap.dataset.embed !== embed) {
                        playerWrap.dataset.embed = embed;
                        playerWrap.innerHTML = `<iframe src="${escapeAttr(embed)}" frameborder="0" allowfullscreen loading="lazy"></iframe>`;
                    }
                } else {
                    playerWrap.style.display = 'none';
                    playerWrap.innerHTML = '';
                    playerWrap.dataset.embed = '';
                    emptyHint.style.display = 'flex';
                }
            };

            urlInput.addEventListener('change', () => {
                const normalized = normalizeVideoEmbedUrl(urlInput.value);
                if (typeof getPos === 'function') {
                    const pos = getPos();
                    if (typeof pos === 'number') {
                        editor.view.dispatch(
                            editor.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, src: normalized })
                        );
                    }
                }
                syncPlayer(normalized);
            });

            urlInput.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    urlInput.dispatchEvent(new Event('change'));
                }
            });

            delBtn.addEventListener('click', (e) => {
                e.preventDefault();
                e.stopPropagation();
                if (typeof getPos === 'function') {
                    const pos = getPos();
                    if (typeof pos === 'number') {
                        editor.chain().focus().deleteRange({ from: pos, to: pos + node.nodeSize }).run();
                    }
                }
            });

            wrap.appendChild(bar);
            wrap.appendChild(playerWrap);
            wrap.appendChild(emptyHint);
            syncPlayer(node.attrs.src);

            return {
                dom: wrap,
                update(updatedNode) {
                    if (updatedNode.type.name !== 'videoEmbed') return false;
                    node = updatedNode;
                    if (document.activeElement !== urlInput && urlInput.value !== (updatedNode.attrs.src || '')) {
                        urlInput.value = updatedNode.attrs.src || '';
                    }
                    syncPlayer(updatedNode.attrs.src);
                    return true;
                },
                stopEvent(event) {
                    return bar.contains(event.target);
                }
            };
        };
    }
});

// ==========================================================================
// 2. Editor Controller Class (Manages TipTap + Bubble Menu + Slash Menu + Image Uploads)
// ==========================================================================

export class StudioArticleEditor {
    constructor(options) {
        this.holderEl = options.holderEl;
        this.onUpdate = options.onUpdate || (() => {});
        this.uploadImageFn = options.uploadImageFn;
        this.notifyFn = options.notifyFn || (() => {});
        this.getArticlesList = options.getArticlesList || (() => []);
        this.editor = null;
        this.replaceTargetPos = null;

        this.bubbleEl = document.getElementById('ed-bubble-menu');
        this.slashEl = document.getElementById('ed-slash-menu');
        this.tableMenuEl = document.getElementById('ed-table-toolbar');
        this.gutterBtnEl = document.getElementById('ed-gutter-add-btn');
        this.fileInputEl = document.getElementById('image-upload-file-input');

        this.slashActive = false;
        this.slashRange = null;
        this.slashFiltered = [];
        this.slashSelectedIdx = 0;

        this.bindGlobalUi();
    }

    getSlashItems() {
        return [
            { id: 'paragraph', icon: '¶', title: 'Обычный текст', desc: 'Простой абзац текста', keys: 'текст абзац p text', action: (ed) => ed.chain().focus().setParagraph().run() },
            { id: 'h2', icon: 'H2', title: 'Заголовок H2', desc: 'Крупный заголовок раздела', keys: 'заголовок h2 heading title', action: (ed) => ed.chain().focus().toggleHeading({ level: 2 }).run() },
            { id: 'h3', icon: 'H3', title: 'Подзаголовок H3', desc: 'Средний подзаголовок', keys: 'подзаголовок h3 subheading', action: (ed) => ed.chain().focus().toggleHeading({ level: 3 }).run() },
            { id: 'image', icon: '📷', title: 'Фото / Скриншот', desc: 'Загрузить файл (или Ctrl+V)', keys: 'фото картинка изображение скриншот image photo', action: () => this.triggerFileUpload() },
            { id: 'ordered', icon: '1.', title: 'Нумерованный список', desc: 'Шаги по порядку (можно с фото)', keys: 'нумерованный список шаги ol list', action: (ed) => ed.chain().focus().toggleOrderedList().run() },
            { id: 'bullet', icon: '•', title: 'Маркированный список', desc: 'Пункты с точками', keys: 'маркированный список ul bullet', action: (ed) => ed.chain().focus().toggleBulletList().run() },
            { id: 'task', icon: '☑', title: 'Чек-лист', desc: 'Список с галочками', keys: 'чеклист задачи галочки task checklist', action: (ed) => ed.chain().focus().toggleTaskList().run() },
            { id: 'warning', icon: '⚠️', title: 'Плашка «Важно»', desc: 'Жёлтое выделение внимания', keys: 'важно внимание предупреждение alert warning', action: (ed) => this.insertSmartBlock({ type: 'alertCard', attrs: { title: 'Важно' }, content: [{ type: 'paragraph' }] }) },
            { id: 'quote', icon: '❝', title: 'Цитата / Подсказка', desc: 'Синяя плашка с пояснением', keys: 'цитата подсказка quote', action: (ed) => this.insertSmartBlock({ type: 'blockquote', attrs: { cite: '' }, content: [{ type: 'paragraph' }] }) },
            { id: 'button', icon: '🔘', title: 'Кнопка-ссылка', desc: 'Telegram, скачивание или переход', keys: 'кнопка ссылка скачать cta button', action: (ed) => this.insertSmartBlock({ type: 'linkButton', attrs: { text: 'Кнопка действия', link: 'https://t.me/android_tv_shop', style: 'primary' } }) },
            { id: 'video', icon: '▶️', title: 'Видео (YouTube / Rutube)', desc: 'Встроить плеер по ссылке', keys: 'видео ютуб рутуб youtube rutube embed', action: (ed) => this.insertSmartBlock({ type: 'videoEmbed', attrs: { src: '', caption: '' } }) },
            { id: 'table', icon: '▦', title: 'Таблица', desc: 'Таблица 2×3 с шапкой', keys: 'таблица table', action: (ed) => ed.chain().focus().insertTable({ rows: 3, cols: 2, withHeaderRow: true }).run() },
            { id: 'hr', icon: '―', title: 'Разделитель', desc: 'Тонкая линия между частями', keys: 'разделитель линия hr divider', action: (ed) => ed.chain().focus().setHorizontalRule().run() }
        ];
    }

    init(initialHtml) {
        if (this.editor) {
            try { this.editor.destroy(); } catch (e) {}
            this.editor = null;
        }
        this.holderEl.innerHTML = '';

        this.editor = new Editor({
            element: this.holderEl,
            _onRetryImageUpload: (uid, file, getPos) => this.handleSingleFileUpload(file, null, uid),
            _onTriggerReplaceImage: (pos) => {
                this.replaceTargetPos = pos;
                this.triggerFileUpload();
            },
            _getArticlesList: () => this.getArticlesList(),
            extensions: [
                StarterKit.configure({
                    heading: { levels: [2, 3] },
                    listItem: false,
                    blockquote: false,
                    bulletList: { keepMarks: true, keepAttributes: false },
                    orderedList: { keepMarks: true, keepAttributes: false }
                }),
                CustomListItem,
                ContinuousOrderedListPlugin,
                Underline,
                Highlight.configure({ HTMLAttributes: { class: 'tg-text-highlight' } }),
                Link.configure({
                    openOnClick: false,
                    autolink: true,
                    HTMLAttributes: { target: '_blank', rel: 'noopener noreferrer' }
                }),
                Placeholder.configure({
                    placeholder: ({ node }) => {
                        if (node.type.name === 'heading') return 'Заголовок раздела...';
                        return 'Напишите текст или введите «/» для добавления блока...';
                    }
                }),
                TaskList,
                CustomTaskItem.configure({ nested: true }),
                Table.configure({ resizable: false, HTMLAttributes: { class: 'article-table' } }),
                TableRow,
                TableHeader,
                TableCell,
                RemoteKeyMark,
                AlertCard,
                QuoteCard,
                ImageFigure,
                LinkButtonNode,
                VideoEmbedNode
            ],
            content: initialHtml || '<p></p>',
            editorProps: {
                attributes: {
                    class: 'tiptap-doc-root',
                    spellcheck: 'true'
                },
                handlePaste: (view, event) => {
                    const items = event.clipboardData && event.clipboardData.items;
                    if (items) {
                        const imageFiles = [];
                        for (const item of items) {
                            if (item.type && item.type.startsWith('image/')) {
                                const file = item.getAsFile();
                                if (file) imageFiles.push(file);
                            }
                        }
                        if (imageFiles.length > 0) {
                            event.preventDefault();
                            imageFiles.forEach(f => this.handleSingleFileUpload(f));
                            return true;
                        }
                    }
                    return false;
                },
                handleDrop: (view, event, slice, moved) => {
                    if (!moved && event.dataTransfer && event.dataTransfer.files && event.dataTransfer.files.length > 0) {
                        const imageFiles = Array.from(event.dataTransfer.files).filter(f => f.type.startsWith('image/'));
                        if (imageFiles.length > 0) {
                            event.preventDefault();
                            const coords = view.posAtCoords({ left: event.clientX, top: event.clientY });
                            if (coords) {
                                this.editor.commands.setTextSelection(coords.pos);
                            }
                            imageFiles.forEach(f => this.handleSingleFileUpload(f));
                            return true;
                        }
                    }
                    return false;
                },
                handleKeyDown: (view, event) => {
                    if (this.slashActive) {
                        if (event.key === 'ArrowDown') {
                            event.preventDefault();
                            this.slashSelectedIdx = (this.slashSelectedIdx + 1) % Math.max(1, this.slashFiltered.length);
                            this.renderSlashMenu();
                            return true;
                        }
                        if (event.key === 'ArrowUp') {
                            event.preventDefault();
                            const len = Math.max(1, this.slashFiltered.length);
                            this.slashSelectedIdx = (this.slashSelectedIdx - 1 + len) % len;
                            this.renderSlashMenu();
                            return true;
                        }
                        if (event.key === 'Enter') {
                            if (this.slashFiltered.length > 0) {
                                event.preventDefault();
                                this.executeSlashItem(this.slashFiltered[this.slashSelectedIdx]);
                                return true;
                            }
                        }
                        if (event.key === 'Escape') {
                            event.preventDefault();
                            this.closeSlashMenu();
                            return true;
                        }
                    }
                    return false;
                }
            },
            onUpdate: ({ editor }) => {
                this.onUpdate(editor);
                this.checkSlashCommand();
                this.updateGutterButton();
                this.updateTableToolbar();
                this.updateRibbonActiveState();
            },
            onSelectionUpdate: () => {
                this.updateBubbleMenu();
                this.updateGutterButton();
                this.updateTableToolbar();
                this.updateRibbonActiveState();
                this.checkSlashCommand();
            },
            onBlur: () => {
                setTimeout(() => {
                    if (this.gutterBtnEl && !this.slashActive) {
                        // Keep subtle if clicking menu
                    }
                }, 150);
            }
        });

        this.updateRibbonActiveState();
    }

    setContent(html) {
        if (!this.editor) {
            this.init(html);
            return;
        }
        this.closeBubbleMenu();
        this.closeSlashMenu();
        this.editor.commands.setContent(html || '<p></p>', false);
        this.updateRibbonActiveState();
        this.updateTableToolbar();
    }

    getHtml() {
        if (!this.editor) return '';
        let html = this.editor.getHTML();
        if (window.ArticleRenderer && typeof window.ArticleRenderer.cleanHtml === 'function') {
            html = window.ArticleRenderer.cleanHtml(html);
        }
        return html;
    }

    undo() {
        if (this.editor) this.editor.chain().focus().undo().run();
    }

    redo() {
        if (this.editor) this.editor.chain().focus().redo().run();
    }

    hasPendingUploads() {
        return pendingUploads.size > 0;
    }

    async awaitPendingUploads() {
        while (pendingUploads.size > 0) {
            await Promise.allSettled(Array.from(pendingUploads));
        }
    }

    /**
     * Inserts a block cleanly right where the cursor is — INCLUDING inside list items!
     * If cursor is on Step 2 of a numbered list, photo/alert/button stays INSIDE Step 2
     * and Step 3 continues smoothly!
     */
    insertSmartBlock(nodeContent) {
        if (!this.editor) return;
        const { state } = this.editor;
        const { $from } = state.selection;

        // Check if cursor sits inside a listItem
        for (let d = $from.depth; d > 0; d--) {
            if ($from.node(d).type.name === 'listItem') {
                // Insert right after the current paragraph/child inside listItem
                const insertPos = (d + 1 <= $from.depth) ? $from.after(d + 1) : $from.end(d);
                const trailPara = { type: 'paragraph' };
                this.editor.chain().focus().insertContentAt(insertPos, [nodeContent, trailPara]).run();
                return;
            }
        }

        // Standard insertion (replace empty paragraph or insert after current block)
        const parentNode = $from.parent;
        if (parentNode && parentNode.type.name === 'paragraph' && parentNode.content.size === 0 && $from.depth === 1) {
            const from = $from.before(1);
            const to = $from.after(1);
            this.editor.chain().focus().insertContentAt({ from, to }, [nodeContent, { type: 'paragraph' }]).run();
        } else {
            const afterPos = $from.depth >= 1 ? $from.after(1) : state.doc.content.size;
            this.editor.chain().focus().insertContentAt(afterPos, [nodeContent, { type: 'paragraph' }]).run();
        }
    }

    triggerFileUpload() {
        if (this.fileInputEl) {
            this.fileInputEl.value = '';
            this.fileInputEl.click();
        }
    }

    async handleSingleFileUpload(file, replacePos = null, existingUploadId = null) {
        if (!file || !this.editor) return;

        const uploadId = existingUploadId || `pending_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        const blobUrl = URL.createObjectURL(file);
        localImageCache.set(uploadId, blobUrl);

        if (typeof replacePos === 'number') {
            const node = this.editor.state.doc.nodeAt(replacePos);
            if (node && node.type.name === 'imageFigure') {
                this.editor.view.dispatch(
                    this.editor.state.tr.setNodeMarkup(replacePos, undefined, {
                        ...node.attrs,
                        src: uploadId,
                        uploadId,
                        uploadStatus: 'uploading'
                    })
                );
            }
        } else if (!existingUploadId) {
            this.insertSmartBlock({
                type: 'imageFigure',
                attrs: {
                    src: uploadId,
                    uploadId,
                    uploadStatus: 'uploading',
                    caption: '',
                    withBorder: false,
                    stretched: false
                }
            });
        } else {
            this.updateImageNodeByUploadId(uploadId, { uploadStatus: 'uploading' });
        }

        const task = (async () => {
            try {
                if (typeof this.uploadImageFn !== 'function') {
                    throw new Error('Функция загрузки не настроена');
                }
                const repoPath = await this.uploadImageFn(file);
                localImageCache.set(repoPath, blobUrl);
                failedFilesCache.delete(uploadId);

                this.updateImageNodeByUploadId(uploadId, {
                    src: repoPath,
                    uploadId: null,
                    uploadStatus: 'done'
                });
                this.onUpdate(this.editor);
                this.notifyFn('Фото загружено на GitHub!', 'success');
            } catch (err) {
                failedFilesCache.set(uploadId, file);
                this.updateImageNodeByUploadId(uploadId, {
                    uploadStatus: 'error'
                });
                this.notifyFn('Ошибка загрузки фото: ' + (err.message || err), 'error');
            } finally {
                pendingUploads.delete(task);
            }
        })();

        pendingUploads.add(task);
        return task;
    }

    updateImageNodeByUploadId(uploadId, attrsPatch) {
        if (!this.editor) return;
        const { state, view } = this.editor;
        let foundPos = null;
        let foundNode = null;

        state.doc.descendants((node, pos) => {
            if (node.type.name === 'imageFigure' && node.attrs.uploadId === uploadId) {
                foundPos = pos;
                foundNode = node;
                return false;
            }
        });

        if (foundPos !== null && foundNode) {
            const tr = state.tr.setNodeMarkup(foundPos, undefined, {
                ...foundNode.attrs,
                ...attrsPatch
            });
            tr.setMeta('addToHistory', false);
            view.dispatch(tr);
        }
    }

    bindGlobalUi() {
        // File input handler (supports multiple files)
        if (this.fileInputEl) {
            this.fileInputEl.addEventListener('change', async (e) => {
                const files = Array.from(e.target.files || []);
                const repPos = this.replaceTargetPos;
                this.replaceTargetPos = null;
                if (!files.length) return;

                if (typeof repPos === 'number') {
                    await this.handleSingleFileUpload(files[0], repPos);
                } else {
                    for (const f of files) {
                        await this.handleSingleFileUpload(f);
                    }
                }
                this.fileInputEl.value = '';
            });
        }

        // Top Sticky Document Ribbon clicks
        const ribbon = document.getElementById('ed-top-ribbon');
        if (ribbon) {
            ribbon.addEventListener('click', (e) => {
                const btn = e.target.closest('[data-cmd]');
                if (!btn || !this.editor) return;
                e.preventDefault();
                const cmd = btn.dataset.cmd;
                this.runToolbarCommand(cmd);
            });
        }

        // Bubble menu clicks
        if (this.bubbleEl) {
            this.bubbleEl.addEventListener('mousedown', (e) => {
                if (!e.target.closest('input')) e.preventDefault();
            });
            this.bubbleEl.addEventListener('click', (e) => {
                const btn = e.target.closest('[data-bcmd]');
                if (!btn || !this.editor) return;
                const cmd = btn.dataset.bcmd;

                if (cmd === 'link') {
                    this.openBubbleLinkMode();
                } else if (cmd === 'link-apply') {
                    const urlInp = this.bubbleEl.querySelector('#ed-bubble-link-inp');
                    const val = (urlInp ? urlInp.value : '').trim();
                    if (val) {
                        this.editor.chain().focus().extendMarkRange('link').setLink({ href: val }).run();
                    } else {
                        this.editor.chain().focus().unsetLink().run();
                    }
                    this.closeBubbleLinkMode();
                } else if (cmd === 'link-remove') {
                    this.editor.chain().focus().unsetLink().run();
                    this.closeBubbleLinkMode();
                } else if (cmd === 'link-cancel') {
                    this.closeBubbleLinkMode();
                } else {
                    this.runToolbarCommand(cmd);
                    this.updateBubbleMenu();
                }
            });

            const linkInp = this.bubbleEl.querySelector('#ed-bubble-link-inp');
            if (linkInp) {
                linkInp.addEventListener('keydown', (e) => {
                    if (e.key === 'Enter') {
                        e.preventDefault();
                        this.bubbleEl.querySelector('[data-bcmd="link-apply"]').click();
                    } else if (e.key === 'Escape') {
                        e.preventDefault();
                        this.closeBubbleLinkMode();
                    }
                });
            }
        }

        // Gutter '+' button
        if (this.gutterBtnEl) {
            this.gutterBtnEl.addEventListener('mousedown', (e) => e.preventDefault());
            this.gutterBtnEl.addEventListener('click', (e) => {
                e.stopPropagation();
                if (!this.editor) return;
                this.openSlashMenuAtCurrentCursor('');
            });
        }

        // Table floating toolbar
        if (this.tableMenuEl) {
            this.tableMenuEl.addEventListener('mousedown', (e) => e.preventDefault());
            this.tableMenuEl.addEventListener('click', (e) => {
                const btn = e.target.closest('[data-tcmd]');
                if (!btn || !this.editor) return;
                const c = btn.dataset.tcmd;
                if (c === 'addRowAfter') this.editor.chain().focus().addRowAfter().run();
                if (c === 'delRow') this.editor.chain().focus().deleteRow().run();
                if (c === 'addColAfter') this.editor.chain().focus().addColumnAfter().run();
                if (c === 'delCol') this.editor.chain().focus().deleteColumn().run();
                if (c === 'toggleHeader') this.editor.chain().focus().toggleHeaderRow().run();
                if (c === 'delTable') this.editor.chain().focus().deleteTable().run();
            });
        }

        // Close slash & bubble menus on outside clicks
        document.addEventListener('mousedown', (e) => {
            if (this.slashActive && this.slashEl && !this.slashEl.contains(e.target) && e.target !== this.gutterBtnEl) {
                this.closeSlashMenu();
            }
            if (this.bubbleEl && !this.bubbleEl.contains(e.target) && !this.holderEl.contains(e.target)) {
                this.closeBubbleMenu();
            }
        });
    }

    runToolbarCommand(cmd) {
        if (!this.editor) return;
        const ed = this.editor;
        switch (cmd) {
            case 'undo': ed.chain().focus().undo().run(); break;
            case 'redo': ed.chain().focus().redo().run(); break;
            case 'bold': ed.chain().focus().toggleBold().run(); break;
            case 'italic': ed.chain().focus().toggleItalic().run(); break;
            case 'underline': ed.chain().focus().toggleUnderline().run(); break;
            case 'strike': ed.chain().focus().toggleStrike().run(); break;
            case 'highlight': ed.chain().focus().toggleHighlight().run(); break;
            case 'code': ed.chain().focus().toggleCode().run(); break;
            case 'remoteKey': ed.chain().focus().toggleRemoteKey().run(); break;
            case 'paragraph': ed.chain().focus().setParagraph().run(); break;
            case 'h2': ed.chain().focus().toggleHeading({ level: 2 }).run(); break;
            case 'h3': ed.chain().focus().toggleHeading({ level: 3 }).run(); break;
            case 'orderedList': ed.chain().focus().toggleOrderedList().run(); break;
            case 'bulletList': ed.chain().focus().toggleBulletList().run(); break;
            case 'taskList': ed.chain().focus().toggleTaskList().run(); break;
            case 'image':
                this.replaceTargetPos = null;
                this.triggerFileUpload();
                break;
            case 'alert':
                this.insertSmartBlock({ type: 'alertCard', attrs: { title: 'Важно' }, content: [{ type: 'paragraph' }] });
                break;
            case 'quote':
                this.insertSmartBlock({ type: 'blockquote', attrs: { cite: '' }, content: [{ type: 'paragraph' }] });
                break;
            case 'linkButton':
                this.insertSmartBlock({ type: 'linkButton', attrs: { text: 'Кнопка действия', link: 'https://t.me/android_tv_shop', style: 'primary' } });
                break;
            case 'video':
                this.insertSmartBlock({ type: 'videoEmbed', attrs: { src: '', caption: '' } });
                break;
            case 'table':
                ed.chain().focus().insertTable({ rows: 3, cols: 2, withHeaderRow: true }).run();
                break;
            case 'hr':
                ed.chain().focus().setHorizontalRule().run();
                break;
        }
        this.updateRibbonActiveState();
    }

    updateRibbonActiveState() {
        const ribbon = document.getElementById('ed-top-ribbon');
        if (!ribbon || !this.editor) return;
        const ed = this.editor;
        const map = {
            h2: ed.isActive('heading', { level: 2 }),
            h3: ed.isActive('heading', { level: 3 }),
            orderedList: ed.isActive('orderedList'),
            bulletList: ed.isActive('bulletList'),
            taskList: ed.isActive('taskList'),
            bold: ed.isActive('bold'),
            italic: ed.isActive('italic'),
            remoteKey: ed.isActive('remoteKey')
        };
        ribbon.querySelectorAll('[data-cmd]').forEach(btn => {
            const cmd = btn.dataset.cmd;
            if (cmd in map) {
                btn.classList.toggle('is-active', !!map[cmd]);
            }
        });
    }

    // Selection Bubble Menu (Telegra.ph Style)
    updateBubbleMenu() {
        if (!this.bubbleEl || !this.editor) return;
        const { state, view } = this.editor;
        const { from, to, empty } = state.selection;

        if (empty || this.slashActive || !view.hasFocus()) {
            // Keep open if link input inside bubble is focused
            if (!this.bubbleEl.contains(document.activeElement)) {
                this.closeBubbleMenu();
            }
            return;
        }

        // Only show on text selections
        const selText = state.doc.textBetween(from, to, ' ');
        if (!selText.trim()) {
            this.closeBubbleMenu();
            return;
        }

        const startCoords = view.coordsAtPos(from);
        const endCoords = view.coordsAtPos(to);
        const centerX = (startCoords.left + endCoords.right) / 2;
        const topY = Math.min(startCoords.top, endCoords.top);

        // Update active state of bubble buttons
        const activeMap = {
            h2: this.editor.isActive('heading', { level: 2 }),
            h3: this.editor.isActive('heading', { level: 3 }),
            bold: this.editor.isActive('bold'),
            italic: this.editor.isActive('italic'),
            underline: this.editor.isActive('underline'),
            strike: this.editor.isActive('strike'),
            highlight: this.editor.isActive('highlight'),
            code: this.editor.isActive('code'),
            link: this.editor.isActive('link'),
            remoteKey: this.editor.isActive('remoteKey')
        };
        this.bubbleEl.querySelectorAll('[data-bcmd]').forEach(b => {
            const c = b.dataset.bcmd;
            if (c in activeMap) b.classList.toggle('is-active', !!activeMap[c]);
        });

        this.bubbleEl.style.display = 'flex';
        const bw = this.bubbleEl.offsetWidth || 340;
        const bh = this.bubbleEl.offsetHeight || 42;
        const left = Math.max(12, Math.min(window.innerWidth - bw - 12, centerX - bw / 2));
        const top = Math.max(12, topY - bh - 10);

        this.bubbleEl.style.left = `${left}px`;
        this.bubbleEl.style.top = `${top}px`;
    }

    openBubbleLinkMode() {
        if (!this.bubbleEl || !this.editor) return;
        const buttonsRow = this.bubbleEl.querySelector('.ed-bubble-btns');
        const linkRow = this.bubbleEl.querySelector('.ed-bubble-link-row');
        const inp = this.bubbleEl.querySelector('#ed-bubble-link-inp');
        if (buttonsRow && linkRow && inp) {
            buttonsRow.style.display = 'none';
            linkRow.style.display = 'flex';
            inp.value = this.editor.getAttributes('link').href || 'https://';
            setTimeout(() => {
                inp.focus();
                inp.select();
            }, 20);
        }
    }

    closeBubbleLinkMode() {
        if (!this.bubbleEl) return;
        const buttonsRow = this.bubbleEl.querySelector('.ed-bubble-btns');
        const linkRow = this.bubbleEl.querySelector('.ed-bubble-link-row');
        if (buttonsRow && linkRow) {
            linkRow.style.display = 'none';
            buttonsRow.style.display = 'flex';
        }
    }

    closeBubbleMenu() {
        if (!this.bubbleEl) return;
        this.closeBubbleLinkMode();
        this.bubbleEl.style.display = 'none';
    }

    // Notion Left Gutter '+' Button
    updateGutterButton() {
        if (!this.gutterBtnEl || !this.editor) return;
        const { state, view } = this.editor;
        const { $from, empty } = state.selection;

        if (!empty || $from.parent.type.name !== 'paragraph' || $from.parent.content.size > 0) {
            this.gutterBtnEl.style.display = 'none';
            return;
        }

        try {
            const coords = view.coordsAtPos($from.pos);
            const paperRect = this.holderEl.getBoundingClientRect();
            // Position nicely on the left edge inside/beside paper
            const top = coords.top;
            const left = Math.max(8, paperRect.left - 34);
            this.gutterBtnEl.style.display = 'flex';
            this.gutterBtnEl.style.top = `${top - 2}px`;
            this.gutterBtnEl.style.left = `${left}px`;
        } catch (e) {
            this.gutterBtnEl.style.display = 'none';
        }
    }

    // Contextual Table Toolbar
    updateTableToolbar() {
        if (!this.tableMenuEl || !this.editor) return;
        if (!this.editor.isActive('table')) {
            this.tableMenuEl.style.display = 'none';
            return;
        }
        const { $from } = this.editor.state.selection;
        let tableDom = null;
        const domAtPos = this.editor.view.domAtPos($from.pos).node;
        const el = domAtPos.nodeType === 1 ? domAtPos : domAtPos.parentElement;
        tableDom = el ? el.closest('table') : null;
        if (!tableDom) {
            this.tableMenuEl.style.display = 'none';
            return;
        }

        const rect = tableDom.getBoundingClientRect();
        this.tableMenuEl.style.display = 'flex';
        const tw = this.tableMenuEl.offsetWidth || 320;
        const left = Math.max(12, Math.min(window.innerWidth - tw - 12, rect.left));
        const top = Math.max(58, rect.top - 42);
        this.tableMenuEl.style.left = `${left}px`;
        this.tableMenuEl.style.top = `${top}px`;
    }

    // Slash Command Menu ('/' or '+')
    checkSlashCommand() {
        if (!this.editor) return;
        const { state } = this.editor;
        const { $from, empty } = state.selection;
        if (!empty || !$from.parent.isTextblock) {
            if (this.slashActive) this.closeSlashMenu();
            return;
        }

        const textBefore = $from.parent.textBetween(0, $from.parentOffset, '\n', '\0');
        const match = textBefore.match(/(?:^|\s)\/([a-zA-Zа-яА-ЯёЁ0-9._-]*)$/);

        if (match) {
            const query = match[1] || '';
            const slashStart = $from.pos - query.length - 1;
            this.slashRange = { from: slashStart, to: $from.pos };
            this.openSlashMenuAtCurrentCursor(query);
        } else if (this.slashActive && this.slashRange) {
            this.closeSlashMenu();
        }
    }

    openSlashMenuAtCurrentCursor(query = '') {
        if (!this.slashEl || !this.editor) return;
        const q = query.trim().toLowerCase();
        const all = this.getSlashItems();
        this.slashFiltered = q
            ? all.filter(it => it.title.toLowerCase().includes(q) || it.keys.includes(q))
            : all;

        if (!this.slashFiltered.length) {
            this.closeSlashMenu();
            return;
        }

        this.slashActive = true;
        this.slashSelectedIdx = Math.min(this.slashSelectedIdx, this.slashFiltered.length - 1);
        if (this.slashSelectedIdx < 0) this.slashSelectedIdx = 0;

        this.renderSlashMenu();

        const { view, state } = this.editor;
        const coords = view.coordsAtPos(state.selection.from);
        this.slashEl.style.display = 'flex';
        const mh = this.slashEl.offsetHeight || 300;
        const mw = this.slashEl.offsetWidth || 280;

        let top = coords.bottom + 8;
        if (top + mh > window.innerHeight - 16) {
            top = Math.max(12, coords.top - mh - 8);
        }
        const left = Math.max(12, Math.min(window.innerWidth - mw - 12, coords.left));
        this.slashEl.style.top = `${top}px`;
        this.slashEl.style.left = `${left}px`;
    }

    renderSlashMenu() {
        if (!this.slashEl) return;
        const list = this.slashEl.querySelector('#ed-slash-list');
        if (!list) return;

        list.innerHTML = this.slashFiltered.map((it, i) => `
            <button type="button" class="ed-slash-item ${i === this.slashSelectedIdx ? 'is-selected' : ''}" data-sidx="${i}">
                <span class="ed-slash-icon">${it.icon}</span>
                <span class="ed-slash-text">
                    <strong>${it.title}</strong>
                    <small>${it.desc}</small>
                </span>
            </button>
        `).join('');

        list.querySelectorAll('.ed-slash-item').forEach(btn => {
            btn.addEventListener('mousedown', (e) => {
                e.preventDefault();
                const idx = parseInt(btn.dataset.sidx, 10);
                this.executeSlashItem(this.slashFiltered[idx]);
            });
        });

        const activeBtn = list.querySelector('.ed-slash-item.is-selected');
        if (activeBtn) activeBtn.scrollIntoView({ block: 'nearest' });
    }

    executeSlashItem(item) {
        if (!item || !this.editor) return;
        const range = this.slashRange;
        this.closeSlashMenu();
        if (range) {
            this.editor.chain().focus().deleteRange(range).run();
        }
        item.action(this.editor);
    }

    closeSlashMenu() {
        this.slashActive = false;
        this.slashRange = null;
        this.slashSelectedIdx = 0;
        if (this.slashEl) this.slashEl.style.display = 'none';
    }
}
