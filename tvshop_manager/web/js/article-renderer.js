/**
 * TV SHOP Unified Article Renderer Engine (CodeX Editor.js Core)
 * Single Source of Truth for rendering Editor.js blocks to HTML across:
 * - Public Article Viewer (article.html)
 * - Online Cloud Admin Studio (admin.html & admin.js)
 * - Local Manager Desktop App (tvshop_manager app.js & index.html)
 */

(function (global) {
    'use strict';

    var ArticleRenderer = {
        version: '2.0.0',

        /**
         * Escape HTML string
         */
        escapeHtml: function (string) {
            if (!string) return '';
            var str = String(string);
            return str
                .replace(/&/g, '&amp;')
                .replace(/</g, '&lt;')
                .replace(/>/g, '&gt;')
                .replace(/"/g, '&quot;')
                .replace(/'/g, '&#39;');
        },

        /**
         * Enhances text with auto-linking and telegram mention badges
         */
        formatLinksAndMentions: function (html) {
            if (!html || typeof html !== 'string') return '';
            
            // 1. Ensure existing <a> tags have target="_blank" if external
            html = html.replace(/<a\s+(?:(?!(?:target|rel)=)[^>])*href=["']([^"']+)["']/gi, function(match, href) {
                if (href.startsWith('http://') || href.startsWith('https://') || href.startsWith('tg://')) {
                    return match + ' target="_blank" rel="noopener noreferrer"';
                }
                return match;
            });

            // 2. Format @username mentions outside existing <a> tags
            html = html.replace(/(^|[\s>])@([a-zA-Z0-9_]{4,32})(?=[<\s.,!?:;]|$)/g, function(match, prefix, user) {
                return prefix + '<a href="https://t.me/' + user + '" target="_blank" rel="noopener noreferrer" class="article-tg-mention">' +
                    '<svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" style="vertical-align:middle;margin-right:2px;"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm4.64 6.8c-.15 1.58-.8 5.42-1.13 7.19-.14.75-.42 1-.68 1.03-.58.05-1.02-.38-1.58-.75-.88-.58-1.38-.94-2.23-1.5-.99-.65-.35-1.01.22-1.59.15-.15 2.71-2.48 2.76-2.69a.2.2 0 00-.05-.18c-.06-.05-.14-.03-.21-.02-.09.02-1.49.95-4.22 2.79-.4.27-.76.41-1.08.4-.36-.01-1.04-.2-1.55-.37-.63-.2-1.12-.31-1.08-.66.02-.18.27-.36.74-.55 2.92-1.27 4.86-2.11 5.83-2.51 2.78-1.16 3.35-1.36 3.73-1.36.08 0 .27.02.39.12.1.08.13.19.14.27-.01.06.01.24 0 .37z"/></svg>@' + user + '</a>';
            });

            return html;
        },

        /**
         * Converts Editor.js JSON data (blocks) into clean, modern semantic HTML
         * @param {Object} data - { time: number, blocks: Array, version?: string }
         * @returns {string} HTML string
         */
        renderBlocks: function (data) {
            if (!data) return '';
            var blocks = Array.isArray(data) ? data : (data.blocks && Array.isArray(data.blocks) ? data.blocks : []);
            if (!blocks.length) return '';

            var htmlParts = [];
            var runningOrderedIndex = 1;

            blocks.forEach(function (block) {
                if (!block) return;
                var type = block.type || 'paragraph';
                var d = block.data || {};

                switch (type) {
                    case 'header': {
                        var level = Math.min(Math.max(parseInt(d.level || 2, 10), 1), 6);
                        var text = d.text || '';
                        if (text.trim()) {
                            htmlParts.push('<h' + level + '>' + ArticleRenderer.formatLinksAndMentions(text) + '</h' + level + '>');
                        }
                        break;
                    }

                    case 'paragraph': {
                        var pText = d.text || '';
                        if (pText.trim()) {
                            htmlParts.push('<p>' + ArticleRenderer.formatLinksAndMentions(pText) + '</p>');
                        }
                        break;
                    }

                    case 'button':
                    case 'linkButton':
                    case 'link': {
                        var btnText = d.text || d.title || d.label || 'Перейти';
                        var btnUrl = d.link || d.url || '#';
                        var btnStyle = d.style || 'primary';
                        
                        var iconSvg = '';
                        if (btnUrl.includes('t.me') || btnUrl.includes('telegram') || btnStyle === 'telegram') {
                            iconSvg = '<svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm4.64 6.8c-.15 1.58-.8 5.42-1.13 7.19-.14.75-.42 1-.68 1.03-.58.05-1.02-.38-1.58-.75-.88-.58-1.38-.94-2.23-1.5-.99-.65-.35-1.01.22-1.59.15-.15 2.71-2.48 2.76-2.69a.2.2 0 00-.05-.18c-.06-.05-.14-.03-.21-.02-.09.02-1.49.95-4.22 2.79-.4.27-.76.41-1.08.4-.36-.01-1.04-.2-1.55-.37-.63-.2-1.12-.31-1.08-.66.02-.18.27-.36.74-.55 2.92-1.27 4.86-2.11 5.83-2.51 2.78-1.16 3.35-1.36 3.73-1.36.08 0 .27.02.39.12.1.08.13.19.14.27-.01.06.01.24 0 .37z"/></svg>';
                        } else if (btnUrl.match(/\.(apk|zip|rar|m3u|m3u8|pdf)$/i) || btnStyle === 'success') {
                            iconSvg = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>';
                        } else if (btnUrl.includes('article')) {
                            iconSvg = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>';
                        } else {
                            iconSvg = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>';
                        }

                        var isExternal = !btnUrl.startsWith('#');
                        var targetAttr = isExternal ? ' target="_blank" rel="noopener noreferrer"' : '';

                        htmlParts.push(
                            '<div class="article-btn-wrapper">' +
                                '<a href="' + ArticleRenderer.escapeHtml(btnUrl) + '" class="article-btn-cta btn-' + btnStyle + '"' + targetAttr + '>' +
                                    iconSvg +
                                    '<span>' + ArticleRenderer.escapeHtml(btnText) + '</span>' +
                                '</a>' +
                            '</div>'
                        );
                        break;
                    }

                    case 'list': {
                        var style = d.style || 'unordered';
                        var isOrdered = style === 'ordered';
                        var isChecklist = style === 'checklist';
                        var items = d.items || [];

                        if (isChecklist) {
                            var checkLis = items.map(function (item) {
                                var text = typeof item === 'string' ? item : (item.content || item.text || '');
                                var isChecked = item && item.meta && item.meta.checked;
                                var checkedClass = isChecked ? ' checked' : '';
                                var boxIcon = isChecked ? '☑' : '☐';
                                return '<li class="article-checklist-item' + checkedClass + '"><span class="checklist-box">' + boxIcon + '</span> ' + text + '</li>';
                            }).join('');
                            htmlParts.push('<ul class="article-checklist-list">' + checkLis + '</ul>');
                        } else {
                            var tag = isOrdered ? 'ol' : 'ul';
                            var startAttr = isOrdered ? ' start="' + runningOrderedIndex + '"' : '';
                            var listLis = items.map(function (item) {
                                var text = typeof item === 'string' ? item : (item.content || item.text || '');
                                if (isOrdered) {
                                    runningOrderedIndex++;
                                }
                                return '<li>' + text + '</li>';
                            }).join('');
                            htmlParts.push('<' + tag + startAttr + '>' + listLis + '</' + tag + '>');
                        }
                        break;
                    }

                    case 'image': {
                        var url = (d.file && d.file.url) || d.url || '';
                        if (!url) break;
                        var caption = d.caption || '';
                        var withBorder = d.withBorder ? ' img-bordered' : '';
                        var stretched = d.stretched ? ' img-stretched' : '';
                        var withBg = d.withBackground ? ' img-with-bg' : '';

                        var captionHtml = caption && caption.trim() 
                            ? '<figcaption class="article-image-caption">' + caption + '</figcaption>' 
                            : '';

                        htmlParts.push(
                            '<figure class="article-image-figure' + withBorder + stretched + withBg + '">' +
                                '<img src="' + url + '" alt="' + ArticleRenderer.escapeHtml(caption) + '" loading="lazy" />' +
                                captionHtml +
                            '</figure>'
                        );
                        break;
                    }

                    case 'quote': {
                        var qText = d.text || '';
                        var cite = d.caption || '';
                        var citeHtml = cite && cite.trim() ? '<cite>' + cite + '</cite>' : '';
                        htmlParts.push(
                            '<blockquote class="article-quote-block">' +
                                '<p>' + qText + '</p>' +
                                citeHtml +
                            '</blockquote>'
                        );
                        break;
                    }

                    case 'warning':
                    case 'alert': {
                        var title = d.title || 'Важно';
                        var message = d.message || '';
                        htmlParts.push(
                            '<div class="article-alert-card">' +
                                '<div class="article-alert-header">' +
                                    '<span class="article-alert-icon">⚠️</span>' +
                                    '<strong>' + ArticleRenderer.escapeHtml(title) + '</strong>' +
                                '</div>' +
                                '<div class="article-alert-body">' + message + '</div>' +
                            '</div>'
                        );
                        break;
                    }

                    case 'table': {
                        var rows = d.content || [];
                        var withHeadings = !!d.withHeadings;
                        if (!rows.length) break;

                        var rowsHtml = rows.map(function (row, rIdx) {
                            var isHeaderRow = withHeadings && rIdx === 0;
                            var cellTag = isHeaderRow ? 'th' : 'td';
                            var cellsHtml = (row || []).map(function (cell) {
                                return '<' + cellTag + '>' + (cell || '') + '</' + cellTag + '>';
                            }).join('');
                            return '<tr>' + cellsHtml + '</tr>';
                        }).join('');

                        htmlParts.push(
                            '<div class="article-table-responsive">' +
                                '<table class="article-table">' +
                                    '<tbody>' + rowsHtml + '</tbody>' +
                                '</table>' +
                            '</div>'
                        );
                        break;
                    }

                    case 'embed': {
                        var embedSrc = d.embed || d.source || '';
                        if (!embedSrc) break;
                        var embedCaption = d.caption || '';
                        var embedCaptionHtml = embedCaption && embedCaption.trim() 
                            ? '<div class="article-embed-caption">' + embedCaption + '</div>' 
                            : '';

                        htmlParts.push(
                            '<div class="article-embed-wrapper">' +
                                '<div class="article-embed-responsive">' +
                                    '<iframe src="' + ArticleRenderer.escapeHtml(embedSrc) + '" frameborder="0" allowfullscreen loading="lazy"></iframe>' +
                                '</div>' +
                                embedCaptionHtml +
                            '</div>'
                        );
                        break;
                    }

                    case 'delimiter': {
                        htmlParts.push('<hr class="article-delimiter" />');
                        break;
                    }

                    case 'code':
                    case 'raw': {
                        var codeContent = d.code || d.html || '';
                        htmlParts.push('<pre><code>' + ArticleRenderer.escapeHtml(codeContent) + '</code></pre>');
                        break;
                    }

                    default: {
                        if (d.text && d.text.trim()) {
                            htmlParts.push('<p>' + d.text + '</p>');
                        }
                        break;
                    }
                }
            });

            return htmlParts.join('\n');
        },

        /**
         * Cleans legacy & editor HTML (removes editor artefacts, normalizes image sources & links)
         */
        cleanHtml: function (html) {
            if (!html || !html.trim()) return '';
            if (typeof document === 'undefined') return html;

            var temp = document.createElement('div');
            temp.innerHTML = html;

            // Remove legacy or transient editor elements
            temp.querySelectorAll('.tg-photo-placeholder, .tg-img-hover-actions, .ed-upload-pill, .ed-img-toolbar, .ed-btn-gear, .ed-embed-bar').forEach(function (el) {
                el.remove();
            });

            var wrappers = temp.querySelectorAll('.tg-img-wrapper');
            wrappers.forEach(function (w) {
                var img = w.querySelector('img');
                if (img) w.replaceWith(img);
            });

            var imgs = temp.querySelectorAll('img');
            imgs.forEach(function (img) {
                var repoSrc = img.getAttribute('data-repo-src') || '';
                var src = repoSrc || img.getAttribute('src') || '';
                src = src.replace(/^https?:\/\/raw\.githubusercontent\.com\/[^\/]+\/[^\/]+\/[^\/]+\/(img\/[^\s"'?]+).*$/i, '$1');
                src = src.replace(/^https?:\/\/[^\/]+\/(?:[^\/]+\/)?(img\/[^\s"']+)/i, '$1');
                src = src.replace(/^https?:\/\/[^\/]+:?\d*\/(img\/[^\s"']+)/i, '$1');
                src = src.replace(/^\.\/(img\/)/i, '$1');
                img.setAttribute('src', src);
                if (!img.getAttribute('loading')) img.setAttribute('loading', 'lazy');
                img.removeAttribute('data-repo-src');
                img.removeAttribute('title');
            });

            var captions = temp.querySelectorAll('.tg-img-caption, .article-image-caption, figcaption');
            captions.forEach(function (el) {
                var txt = el.textContent.trim();
                if (!txt || txt === 'Подпись' || txt === 'Подпись к фото...' || txt === 'Подпись к фото') {
                    el.remove();
                } else {
                    el.removeAttribute('contenteditable');
                }
            });

            // Remove transient editor attributes
            temp.querySelectorAll('[contenteditable], [data-node-view-wrapper], .ProseMirror-trailingBreak').forEach(function (el) {
                if (el.classList.contains('ProseMirror-trailingBreak')) {
                    el.remove();
                    return;
                }
                el.removeAttribute('contenteditable');
            });

            // Ensure external links open safely in new tab
            temp.querySelectorAll('a[href]').forEach(function (a) {
                var href = a.getAttribute('href') || '';
                if (/^(https?:\/\/|tg:\/\/)/i.test(href)) {
                    a.setAttribute('target', '_blank');
                    a.setAttribute('rel', 'noopener noreferrer');
                }
            });

            // Auto-link plain @username mentions safely in text nodes (skipping existing <a>, <code>, <pre>, <kbd>)
            if (typeof NodeFilter !== 'undefined') {
                var walker = document.createTreeWalker(temp, NodeFilter.SHOW_TEXT, null, false);
                var textNodes = [];
                var tn;
                while ((tn = walker.nextNode())) {
                    if (tn.parentElement && !tn.parentElement.closest('a, code, pre, kbd, script, style, cite')) {
                        if (/@[a-zA-Z0-9_]{4,32}/.test(tn.nodeValue || '')) {
                            textNodes.push(tn);
                        }
                    }
                }
                textNodes.forEach(function (node) {
                    var val = node.nodeValue;
                    var parts = val.split(/(@[a-zA-Z0-9_]{4,32})/g);
                    if (parts.length <= 1) return;
                    var frag = document.createDocumentFragment();
                    parts.forEach(function (part) {
                        var m = part.match(/^@([a-zA-Z0-9_]{4,32})$/);
                        if (m) {
                            var a = document.createElement('a');
                            a.href = 'https://t.me/' + m[1];
                            a.target = '_blank';
                            a.rel = 'noopener noreferrer';
                            a.className = 'article-tg-mention';
                            a.innerHTML = '<svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" style="vertical-align:middle;margin-right:2px;"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm4.64 6.8c-.15 1.58-.8 5.42-1.13 7.19-.14.75-.42 1-.68 1.03-.58.05-1.02-.38-1.58-.75-.88-.58-1.38-.94-2.23-1.5-.99-.65-.35-1.01.22-1.59.15-.15 2.71-2.48 2.76-2.69a.2.2 0 00-.05-.18c-.06-.05-.14-.03-.21-.02-.09.02-1.49.95-4.22 2.79-.4.27-.76.41-1.08.4-.36-.01-1.04-.2-1.55-.37-.63-.2-1.12-.31-1.08-.66.02-.18.27-.36.74-.55 2.92-1.27 4.86-2.11 5.83-2.51 2.78-1.16 3.35-1.36 3.73-1.36.08 0 .27.02.39.12.1.08.13.19.14.27-.01.06.01.24 0 .37z"/></svg>@' + m[1];
                            frag.appendChild(a);
                        } else if (part) {
                            frag.appendChild(document.createTextNode(part));
                        }
                    });
                    node.parentNode.replaceChild(frag, node);
                });
            }

            // Keep TaskList checkboxes readonly-friendly in public view while preserving checked visuals
            temp.querySelectorAll('ul[data-type="taskList"] input[type="checkbox"]').forEach(function (cb) {
                var li = cb.closest('li[data-checked]');
                if (li && li.getAttribute('data-checked') === 'true') {
                    cb.setAttribute('checked', 'checked');
                } else {
                    cb.removeAttribute('checked');
                }
                cb.setAttribute('disabled', 'disabled');
            });

            var lis = temp.querySelectorAll('li');
            lis.forEach(function (li) {
                var txt = li.textContent.trim();
                if (!txt && !li.querySelector('img, span, strong, b, a, figure, input')) {
                    li.remove();
                }
            });

            var lists = temp.querySelectorAll('ol, ul');
            lists.forEach(function (l) {
                if (!l.querySelector('li')) {
                    l.remove();
                }
            });

            return temp.innerHTML;
        },

        /**
         * High-level article renderer
         * Accepts an article object or Editor.js data and returns formatted HTML
         */
        render: function (articleOrData) {
            if (!articleOrData) return '';

            // 0. If article was edited in Studio v2 (TipTap HTML), contentHtml is the authoritative source
            if ((articleOrData.editorVersion === 2 || articleOrData.preferHtml === true) && articleOrData.contentHtml && articleOrData.contentHtml.trim()) {
                return this.cleanHtml(articleOrData.contentHtml);
            }

            // 1. Check if passed an Editor.js data object
            if (articleOrData.blocks && Array.isArray(articleOrData.blocks) && articleOrData.blocks.length > 0) {
                return this.renderBlocks(articleOrData);
            }

            // 2. Check if passed an Article model with contentData
            if (articleOrData.contentData && articleOrData.contentData.blocks && articleOrData.contentData.blocks.length > 0) {
                return this.renderBlocks(articleOrData.contentData);
            }

            // 3. Fallback: check article.blocks legacy field
            if (articleOrData.blocks && articleOrData.blocks.blocks && Array.isArray(articleOrData.blocks.blocks)) {
                return this.renderBlocks(articleOrData.blocks);
            }

            // 4. Fallback: clean contentHtml
            if (articleOrData.contentHtml && articleOrData.contentHtml.trim()) {
                return this.cleanHtml(articleOrData.contentHtml);
            }

            return '';
        },

        /**
         * Converts raw HTML into Editor.js blocks (for Telegram paste / import)
         */
        htmlToEditorData: function (html) {
            if (!html || !html.trim()) {
                return { time: Date.now(), blocks: [{ type: 'paragraph', data: { text: '' } }] };
            }

            if (typeof document === 'undefined') {
                return { time: Date.now(), blocks: [{ type: 'paragraph', data: { text: html } }] };
            }

            var tempDiv = document.createElement('div');
            tempDiv.innerHTML = html.trim();
            var blocks = [];

            function processNode(node) {
                if (node.nodeType === Node.TEXT_NODE) {
                    var text = node.textContent.trim();
                    if (text) {
                        blocks.push({ type: 'paragraph', data: { text: ArticleRenderer.escapeHtml(text) } });
                    }
                    return;
                }
                if (node.nodeType !== Node.ELEMENT_NODE) return;

                var tag = node.tagName.toLowerCase();

                if (/^h[1-6]$/.test(tag)) {
                    var level = parseInt(tag.charAt(1), 10);
                    blocks.push({
                        type: 'header',
                        data: {
                            text: node.innerHTML.trim(),
                            level: Math.min(Math.max(level, 2), 4)
                        }
                    });
                    return;
                }

                if (tag === 'ol' || tag === 'ul') {
                    var style = tag === 'ol' ? 'ordered' : 'unordered';
                    var items = [];
                    Array.from(node.children).forEach(function (child) {
                        if (child.tagName.toLowerCase() === 'li') {
                            items.push(child.innerHTML.trim());
                        }
                    });
                    if (items.length > 0) {
                        blocks.push({
                            type: 'list',
                            data: { style: style, items: items }
                        });
                    }
                    return;
                }

                if (tag === 'img' || node.classList.contains('article-image-figure') || tag === 'figure') {
                    var imgEl = tag === 'img' ? node : node.querySelector('img');
                    if (imgEl && imgEl.getAttribute('src')) {
                        var captionEl = node.querySelector('.article-image-caption') || node.querySelector('figcaption');
                        var captionText = captionEl ? captionEl.innerHTML.trim() : (imgEl.getAttribute('alt') || '');
                        blocks.push({
                            type: 'image',
                            data: {
                                file: { url: imgEl.getAttribute('src') },
                                caption: captionText,
                                withBorder: node.classList.contains('img-bordered') || false,
                                stretched: node.classList.contains('img-stretched') || false,
                                withBackground: false
                            }
                        });
                    }
                    return;
                }

                if (tag === 'blockquote') {
                    var citeEl = node.querySelector('cite');
                    var citeText = citeEl ? citeEl.innerHTML.trim() : '';
                    if (citeEl) citeEl.remove();
                    blocks.push({
                        type: 'quote',
                        data: {
                            text: node.innerHTML.trim(),
                            caption: citeText,
                            alignment: 'left'
                        }
                    });
                    return;
                }

                if (node.classList.contains('article-alert-card') || node.classList.contains('tg-highlight-box') || node.classList.contains('cdx-warning')) {
                    var titleEl = node.querySelector('b') || node.querySelector('strong') || node.querySelector('.cdx-warning__title');
                    var titleText = titleEl ? titleEl.innerHTML.trim() : 'Важно';
                    if (titleEl) titleEl.remove();
                    blocks.push({
                        type: 'warning',
                        data: {
                            title: titleText,
                            message: node.innerHTML.trim()
                        }
                    });
                    return;
                }

                if (tag === 'iframe' || node.querySelector('iframe')) {
                    var iframe = tag === 'iframe' ? node : node.querySelector('iframe');
                    if (iframe && iframe.getAttribute('src')) {
                        var src = iframe.getAttribute('src');
                        blocks.push({
                            type: 'embed',
                            data: {
                                service: src.includes('rutube') ? 'rutube' : 'youtube',
                                source: src,
                                embed: src,
                                caption: ''
                            }
                        });
                    }
                    return;
                }

                if (tag === 'table' || node.querySelector('table')) {
                    var tbl = tag === 'table' ? node : node.querySelector('table');
                    var rows = Array.from(tbl.querySelectorAll('tr')).map(function (tr) {
                        return Array.from(tr.querySelectorAll('th, td')).map(function (cell) {
                            return cell.innerHTML.trim();
                        });
                    });
                    if (rows.length > 0) {
                        var withHeadings = tbl.querySelector('th') !== null;
                        blocks.push({
                            type: 'table',
                            data: { withHeadings: withHeadings, content: rows }
                        });
                    }
                    return;
                }

                if (tag === 'hr') {
                    blocks.push({ type: 'delimiter', data: {} });
                    return;
                }

                if (tag === 'p') {
                    var pContent = node.innerHTML.trim();
                    if (pContent) {
                        blocks.push({ type: 'paragraph', data: { text: pContent } });
                    }
                    return;
                }

                if (node.children.length > 0) {
                    Array.from(node.children).forEach(processNode);
                } else {
                    var txt = node.innerHTML.trim();
                    if (txt) blocks.push({ type: 'paragraph', data: { text: txt } });
                }
            }

            Array.from(tempDiv.children).forEach(processNode);
            return { time: Date.now(), blocks: blocks };
        },

        /**
         * Calculates estimated reading time in minutes
         */
        calculateReadTime: function (data) {
            var wordCount = 0;
            if (data && data.blocks) {
                data.blocks.forEach(function (b) {
                    var d = b.data || {};
                    var text = (d.text || d.message || d.title || d.caption || '') + ' ' + (Array.isArray(d.items) ? d.items.join(' ') : '');
                    if (typeof document !== 'undefined') {
                        var clean = document.createElement('div');
                        clean.innerHTML = text;
                        var plain = clean.textContent.trim();
                        if (plain) wordCount += plain.split(/\s+/).filter(Boolean).length;
                    } else {
                        wordCount += text.replace(/<[^>]*>/g, '').split(/\s+/).filter(Boolean).length;
                    }
                });
            }
            return Math.max(1, Math.ceil(wordCount / 150));
        },

        /**
         * Generates complete standalone HTML file with Open Graph tags for Telegram previews
         */
        generateArticleHtml: function (article, options) {
            options = options || {};
            var baseUrl = options.baseUrl || 'https://tvshopru.github.io/sup.tvshop';
            var title = (article && article.title) ? article.title.trim() : 'Статья TV SHOP';
            var author = (article && article.author) ? article.author.trim() : 'TV SHOP';
            var date = (article && article.date) ? article.date.trim() : 'Сегодня';
            var category = (article && article.category) ? article.category.trim() : '';
            var artId = (article && article.id) ? article.id : 'article';
            var videoUrl = (article && article.videoUrl) ? article.videoUrl.trim() : '';
            var supportTg = options.supportTg || (global.portalConfig && global.portalConfig.supportTg) || '@android_tv_shop';
            var supportMax = options.supportMax || (global.portalConfig && global.portalConfig.supportMax) || 'https://max.ru/join/K8fJHylVHjrJMeqV36SWe8wsdHSTUjl3t8iWhAfHFyk';
            var tgUrl = 'https://t.me/' + supportTg.replace('@', '');

            // Render body HTML and fix image paths for articles in /articles/ folder
            var bodyHtml = this.render(article) || '<p>' + (article.description || '') + '</p>';
            bodyHtml = bodyHtml.replace(/src=["'](\.?\/)?img\//gi, 'src="../img/');

            // Extract plain text for description (max 180 chars)
            var plainText = (bodyHtml || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
            var description = plainText.length > 180 ? plainText.substring(0, 177) + '...' : (plainText || 'Инструкции и руководства от TV SHOP');

            // Always use official square TV SHOP logo for compact Telegram snippet on the right
            var ogImage = 'https://tvshopru.github.io/sup.tvshop/app_logo.png';

            var canonicalUrl = baseUrl + '/articles/' + encodeURIComponent(artId) + '.html';

            var videoBtnHtml = videoUrl ? 
                '<a href="' + this.escapeHtml(videoUrl) + '" target="_blank" class="video-banner-btn">' +
                    '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>' +
                    '<span>Смотреть видеоверсию инструкции</span>' +
                '</a>' : '';

            var catHtml = category ? '<span class="meta-dot">•</span><span style="background:var(--accent-light); color:var(--accent-color); font-weight:700; padding:2px 8px; border-radius:10px; font-size:0.85em;">' + this.escapeHtml(category) + '</span>' : '';

            return '<!DOCTYPE html>\n' +
'<html lang="ru">\n' +
'<head>\n' +
'    <meta charset="UTF-8">\n' +
'    <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=5.0, user-scalable=yes">\n' +
'    <title>' + this.escapeHtml(title) + ' - TV SHOP</title>\n' +
'    <meta name="description" content="' + this.escapeHtml(description) + '">\n' +
'    <link rel="icon" type="image/png" href="../app_logo.png?v=2">\n' +
'    <link rel="canonical" href="' + canonicalUrl + '">\n\n' +
'    <!-- Open Graph for Telegram & Social Previews (Compact Title-Only Card) -->\n' +
'    <meta property="og:site_name" content="TV SHOP">\n' +
'    <meta property="og:type" content="article">\n' +
'    <meta property="og:title" content="' + this.escapeHtml(title) + '">\n' +
'    <meta property="og:description" content="' + this.escapeHtml(description) + '">\n' +
'    <meta property="og:image" content="' + this.escapeHtml(ogImage) + '">\n' +
'    <meta property="og:image:width" content="300">\n' +
'    <meta property="og:image:height" content="300">\n' +
'    <meta property="og:url" content="' + canonicalUrl + '">\n\n' +
'    <!-- Twitter Card (Compact summary) -->\n' +
'    <meta name="twitter:card" content="summary">\n' +
'    <meta name="twitter:title" content="' + this.escapeHtml(title) + '">\n' +
'    <meta name="twitter:image" content="' + this.escapeHtml(ogImage) + '">\n\n' +
'    <!-- Unified Stylesheet -->\n' +
'    <link rel="stylesheet" href="../css/article.css?v=20261214_01">\n' +
'    <style>\n' +
'        :root {\n' +
'            --bg-color: #ffffff;\n' +
'            --bg-secondary: #f8fafc;\n' +
'            --card-bg: #ffffff;\n' +
'            --text-primary: #111827;\n' +
'            --text-secondary: #4b5563;\n' +
'            --text-muted: #64748b;\n' +
'            --accent-color: #2481cc;\n' +
'            --accent-hover: #1b66a3;\n' +
'            --accent-light: #e8f4fd;\n' +
'            --border-color: #e5e7eb;\n' +
'            --header-bg: rgba(255, 255, 255, 0.85);\n' +
'        }\n' +
'        body.dark-theme {\n' +
'            --bg-color: #0f141c;\n' +
'            --bg-secondary: #171f2b;\n' +
'            --card-bg: #171f2b;\n' +
'            --text-primary: #f3f4f6;\n' +
'            --text-secondary: #cbd5e1;\n' +
'            --text-muted: #64748b;\n' +
'            --accent-color: #00b4d8;\n' +
'            --accent-hover: #0096c7;\n' +
'            --accent-light: rgba(0, 180, 216, 0.12);\n' +
'            --border-color: #243042;\n' +
'            --header-bg: rgba(15, 20, 28, 0.85);\n' +
'        }\n' +
'        * { box-sizing: border-box; margin: 0; padding: 0; -webkit-tap-highlight-color: transparent; }\n' +
'        body {\n' +
'            background-color: var(--bg-color);\n' +
'            color: var(--text-primary);\n' +
'            font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;\n' +
'            font-size: 17px;\n' +
'            line-height: 1.7;\n' +
'            min-height: 100vh;\n' +
'            display: flex;\n' +
'            flex-direction: column;\n' +
'            transition: background-color 0.2s ease, color 0.2s ease;\n' +
'        }\n' +
'        .top-navbar {\n' +
'            position: sticky;\n' +
'            top: 0;\n' +
'            z-index: 100;\n' +
'            backdrop-filter: blur(12px);\n' +
'            -webkit-backdrop-filter: blur(12px);\n' +
'            background: var(--header-bg);\n' +
'            border-bottom: 1px solid var(--border-color);\n' +
'            padding: 10px 20px;\n' +
'            display: flex;\n' +
'            align-items: center;\n' +
'            justify-content: space-between;\n' +
'        }\n' +
'        .brand-link { display: flex; align-items: center; text-decoration: none; flex-shrink: 0; }\n' +
'        .brand-link img { width: 30px; height: 30px; border-radius: 6px; object-fit: contain; }\n' +
'        .nav-actions { display: flex; align-items: center; gap: 6px; flex-shrink: 0; }\n' +
'        .nav-btn {\n' +
'            background: transparent;\n' +
'            border: 1px solid var(--border-color);\n' +
'            color: var(--text-secondary);\n' +
'            border-radius: 16px;\n' +
'            padding: 4px 9px;\n' +
'            font-size: 0.8em;\n' +
'            font-weight: 600;\n' +
'            cursor: pointer;\n' +
'            display: inline-flex;\n' +
'            align-items: center;\n' +
'            gap: 4px;\n' +
'            text-decoration: none;\n' +
'            white-space: nowrap;\n' +
'            transition: all 0.2s;\n' +
'            line-height: 1.2;\n' +
'        }\n' +
'        .nav-btn:hover { background: var(--accent-light); color: var(--accent-color); border-color: var(--accent-color); }\n' +
'        .nav-btn-icon { width: 30px; height: 30px; padding: 0; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; }\n' +
'        .article-container { width: 100%; max-width: 740px; margin: 0 auto; padding: 36px 20px 80px 20px; flex: 1; }\n' +
'        .article-header { margin-bottom: 30px; padding-bottom: 22px; border-bottom: 1px solid var(--border-color); }\n' +
'        .article-title { font-size: 2.2em; font-weight: 800; line-height: 1.25; color: var(--text-primary); margin-bottom: 0; letter-spacing: -0.5px; }\n' +
'        @media (max-width: 600px) { .article-title { font-size: 1.75em; } .article-container { padding: 20px 16px 60px 16px; } }\n' +
'        .video-banner-btn {\n' +
'            display: flex; align-items: center; justify-content: center; gap: 10px;\n' +
'            background: var(--accent-light); color: var(--accent-color); border: 1px solid var(--accent-color);\n' +
'            border-radius: 12px; padding: 14px 20px; text-decoration: none; font-weight: 700; font-size: 1em;\n' +
'            margin-bottom: 28px; transition: all 0.2s;\n' +
'        }\n' +
'        .video-banner-btn:hover { background: var(--accent-color); color: #ffffff; box-shadow: 0 4px 14px rgba(36, 129, 204, 0.3); }\n' +
'        .lightbox-overlay { position: fixed; inset: 0; background: rgba(0,0,0,0.92); backdrop-filter: blur(8px); z-index: 99999; display: none; align-items: center; justify-content: center; cursor: zoom-out; padding: 20px; }\n' +
'        .lightbox-overlay.active { display: flex; }\n' +
'        .lightbox-img { max-width: 96%; max-height: 94%; object-fit: contain; border-radius: 8px; box-shadow: 0 10px 40px rgba(0,0,0,0.8); }\n' +
'        .lightbox-close { position: absolute; top: 16px; right: 16px; width: 42px; height: 42px; background: rgba(255,255,255,0.15); color: #fff; border-radius: 50%; display: flex; align-items: center; justify-content: center; font-size: 24px; cursor: pointer; }\n' +
'        .share-toast { position: fixed; bottom: 24px; left: 50%; transform: translateX(-50%) translateY(100px); background: #1e293b; color: #fff; padding: 10px 20px; border-radius: 30px; font-size: 0.88em; font-weight: 600; opacity: 0; transition: all 0.3s cubic-bezier(0.16, 1, 0.3, 1); z-index: 1000; box-shadow: 0 4px 20px rgba(0,0,0,0.25); pointer-events: none; }\n' +
'        .share-toast.show { transform: translateX(-50%) translateY(0); opacity: 1; }\n' +
'    </style>\n' +
'</head>\n' +
'<body>\n' +
'    <header class="top-navbar">\n' +
'        <a href="../articles.html" class="brand-link" title="Все статьи TV SHOP">\n' +
'            <img src="../app_logo.png" alt="TV SHOP Logo">\n' +
'        </a>\n' +
'        <div class="nav-actions">\n' +
'            <a href="../articles.html" class="nav-btn" title="Вернуться к списку статей">\n' +
'                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M19 12H5M12 19l-7-7 7-7"/></svg>\n' +
'                <span>Все статьи</span>\n' +
'            </a>\n' +
'            <button type="button" class="nav-btn nav-btn-icon" id="btn-theme-toggle" title="Переключить тему">\n' +
'                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="5"/><path d="M12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4"/></svg>\n' +
'            </button>\n' +
'            <button type="button" class="nav-btn nav-btn-icon" id="btn-share-article" title="Поделиться статьей">\n' +
'                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><line x1="8.59" y1="13.51" x2="15.42" y2="17.49"/><line x1="15.41" y1="6.51" x2="8.59" y2="10.49"/></svg>\n' +
'            </button>\n' +
'        </div>\n' +
'    </header>\n\n' +
'    <main class="article-container">\n' +
'        <article>\n' +
'            <header class="article-header">\n' +
'                <h1 class="article-title">' + this.escapeHtml(title) + '</h1>\n' +
'                <div class="article-meta-row">\n' +
'                    <a href="' + this.escapeHtml(tgUrl) + '" target="_blank" rel="noopener noreferrer" class="author-badge">\n' +
'                        <svg viewBox="0 0 24 24" fill="#2481cc" style="width:16px;height:16px;"><circle cx="12" cy="12" r="12" fill="#2481cc"/><path d="M5.4 11.9l11.7-4.5c.5-.2 1.1.1 1 .7l-2 9.4c-.1.6-.7.8-1.2.5l-3.3-2.4-1.6 1.5c-.2.2-.4.3-.7.3l.2-3.4 6.2-5.6c.3-.2-.1-.4-.4-.2l-7.7 4.9-3.3-1c-.7-.2-.7-.7.1-1z" fill="#fff"/></svg>\n' +
'                        <span>' + this.escapeHtml(author) + '</span>\n' +
'                    </a>\n' +
'                    <span class="meta-dot">•</span>\n' +
'                    <span class="article-meta-date">' + this.escapeHtml(date) + '</span>\n' +
'                    ' + catHtml + '\n' +
'                </div>\n' +
'            </header>\n\n' +
'            ' + videoBtnHtml + '\n\n' +
'            <div class="article-body">\n' +
'                ' + bodyHtml + '\n' +
'            </div>\n\n' +
'            <footer class="article-footer">\n' +
'                <div class="footer-channel-card">\n' +
'                    <div class="footer-channel-info">\n' +
'                        <img src="../app_logo.png" alt="TV SHOP Logo">\n' +
'                        <div class="footer-channel-text">\n' +
'                            <div class="footer-channel-title">TV SHOP — Каналы и поддержка</div>\n' +
'                            <div class="footer-channel-desc">Новости, обновления инструкций и связь с поддержкой</div>\n' +
'                        </div>\n' +
'                    </div>\n' +
'                    <div class="footer-channel-actions">\n' +
'                        <a href="' + this.escapeHtml(tgUrl) + '" target="_blank" rel="noopener noreferrer" class="channel-btn-tg" title="Канал TV SHOP в Telegram">\n' +
'                            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm4.64 6.8c-.15 1.58-.8 5.42-1.13 7.19-.14.75-.42 1-.68 1.03-.58.05-1.02-.38-1.58-.75-.88-.58-1.38-.94-2.23-1.5-.99-.65-.35-1.01.22-1.59.15-.15 2.71-2.48 2.76-2.69a.2.2 0 00-.05-.18c-.06-.05-.14-.03-.21-.02-.09.02-1.49.95-4.22 2.79-.4.27-.76.41-1.08.4-.36-.01-1.04-.2-1.55-.37-.63-.2-1.12-.31-1.08-.66.02-.18.27-.36.74-.55 2.92-1.27 4.86-2.11 5.83-2.51 2.78-1.16 3.35-1.36 3.73-1.36.08 0 .27.02.39.12.1.08.13.19.14.27-.01.06.01.24 0 .37z"/></svg>\n' +
'                            <span>Telegram</span>\n' +
'                        </a>\n' +
'                        <a href="' + this.escapeHtml(supportMax) + '" target="_blank" rel="noopener noreferrer" class="channel-btn-max" title="Канал TV SHOP в MAX">\n' +
'                            <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor"><path d="M12 3C6.477 3 2 6.94 2 11.8c0 2.76 1.45 5.23 3.73 6.86-.16.92-.61 2.45-1.78 3.52 0 0 2.42.12 4.75-1.45.98.27 2.02.42 3.3.42 5.523 0 10-3.94 10-8.8S17.523 3 12 3z"/></svg>\n' +
'                            <span>Канал MAX</span>\n' +
'                        </a>\n' +
'                    </div>\n' +
'                </div>\n' +
'            </footer>\n' +
'        </article>\n' +
'    </main>\n\n' +
'    <div class="lightbox-overlay" id="lightbox-overlay"><div class="lightbox-close">&times;</div><img class="lightbox-img" id="lightbox-img" alt="Просмотр фото"></div>\n' +
'    <div class="share-toast" id="share-toast">✓ Ссылка скопирована в буфер обмена!</div>\n\n' +
'    <script>\n' +
'        (function() {\n' +
'            var savedTheme = localStorage.getItem("tvshop_theme") || "light";\n' +
'            if (savedTheme === "dark") document.body.classList.add("dark-theme");\n' +
'            document.getElementById("btn-theme-toggle").addEventListener("click", function() {\n' +
'                document.body.classList.toggle("dark-theme");\n' +
'                localStorage.setItem("tvshop_theme", document.body.classList.contains("dark-theme") ? "dark" : "light");\n' +
'            });\n' +
'            document.getElementById("btn-share-article").addEventListener("click", function() {\n' +
'                var url = window.location.href;\n' +
'                if (navigator.clipboard) {\n' +
'                    navigator.clipboard.writeText(url).then(showToast);\n' +
'                } else {\n' +
'                    prompt("Скопируйте ссылку:", url);\n' +
'                }\n' +
'            });\n' +
'            var lb = document.getElementById("lightbox-overlay");\n' +
'            var lbImg = document.getElementById("lightbox-img");\n' +
'            document.querySelectorAll(".article-body img").forEach(function(img) {\n' +
'                img.addEventListener("click", function() { lbImg.src = img.src; lb.classList.add("active"); });\n' +
'            });\n' +
'            if (lb) lb.addEventListener("click", function() { lb.classList.remove("active"); lbImg.src = ""; });\n' +
'            document.addEventListener("keydown", function(e) { if (e.key === "Escape" && lb) { lb.classList.remove("active"); } });\n' +
'            function showToast() {\n' +
'                var toast = document.getElementById("share-toast");\n' +
'                toast.classList.add("show");\n' +
'                setTimeout(function() { toast.classList.remove("show"); }, 2500);\n' +
'            }\n' +
'        })();\n' +
'    </script>\n' +
'</body>\n' +
'</html>';
        }
    };

    // Alias for compatibility
    ArticleRenderer.parseHtmlToBlocks = ArticleRenderer.htmlToEditorData;

    // Export module
    if (typeof module !== 'undefined' && module.exports) {
        module.exports = ArticleRenderer;
    } else {
        global.ArticleRenderer = ArticleRenderer;
    }
})(typeof window !== 'undefined' ? window : this);
