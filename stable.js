// ==UserScript==
// @name         SimpleCSS v1.7 [Ultimate Speed]
// @namespace    https://github.com
// @version      1.7
// @description  Мгновенные переходы (Mobile + Desktop), оптимизация шрифтов и Quicklink-логика
// @match        *://*/*
// @run-at       document-start
// @grant        none
// ==/UserScript==

(function () {
  'use strict';

  const CONFIG = {
    MAX_IMAGE_SIDE: 1024,
    QUALITY: 0.5,
    CULLING_MARGIN: '300px',
    // Настройки предзагрузки
    PREFETCH_MOBILE: true,
    PREFETCH_VIEWPORT: true, // Предзагружать ссылки в зоне видимости (Quicklink style)
  };

  const isMobile = /Mobi|Android/i.test(navigator.userAgent);
  const processedImages = new WeakSet();
  const prefetchedLinks = new Set();

  // 1. ОПТИМИЗАЦИЯ ШРИФТОВ И СТИЛЕЙ
  function injectStyles() {
    const style = document.createElement('style');
    style.id = 'simple-css-core';
    style.textContent = `
      /* Убираем задержку отрисовки текста */
      @font-face { font-display: swap !important; }
      
      /* Критическая оптимизация рендера */
      * {
        backdrop-filter: none !important;
        filter: none !important;
        -webkit-tap-highlight-color: transparent;
      }

      /* Плавность для Frustum Culling */
      .sc-cull-hidden {
        visibility: hidden !important;
        opacity: 0 !important;
        pointer-events: none !important;
      }
      .sc-cull-visible {
        visibility: visible !important;
        opacity: 1 !important;
        transition: opacity 0.2s ease-in !important;
      }
    `;
    document.documentElement.appendChild(style);
  }

  // 2. МОЛНИЕНОСНАЯ НАВИГАЦИЯ (Speculation Rules + Упреждающее касание)
  function initPrefetcher() {
    const useSpeculation = HTMLScriptElement.supports?.('speculationrules');

    const prefetch = (url) => {
      if (!url || prefetchedLinks.has(url) || url.includes('#') || url.includes('logout')) return;
      
      if (useSpeculation) {
        const specScript = document.createElement('script');
        specScript.type = 'speculationrules';
        specScript.textContent = JSON.stringify({
          prerender: [{ source: "list", urls: [url] }]
        });
        document.head.appendChild(specScript);
      } else {
        const link = document.createElement('link');
        link.rel = 'prefetch';
        link.href = url;
        document.head.appendChild(link);
      }
      prefetchedLinks.add(url);
    };

    // События для Desktop (hover) и Mobile (touchstart)
    document.addEventListener('mouseover', e => {
      const a = e.target.closest('a');
      if (a) prefetch(a.href);
    }, { passive: true });

    if (CONFIG.PREFETCH_MOBILE) {
      document.addEventListener('touchstart', e => {
        const a = e.target.closest('a');
        if (a) prefetch(a.href);
      }, { passive: true });
    }

    // Quicklink-логика: предзагрузка ссылок в зоне видимости
    if (CONFIG.PREFETCH_VIEWPORT && window.IntersectionObserver) {
      const linkObserver = new IntersectionObserver(entries => {
        entries.forEach(entry => {
          if (entry.isIntersecting) {
            prefetch(entry.target.href);
            linkObserver.unobserve(entry.target);
          }
        });
      });

      const observeLinks = (root) => {
        const links = root.querySelectorAll('a');
        links.forEach(link => {
          if (link.hostname === window.location.hostname) {
            linkObserver.observe(link);
          }
        });
      };
      
      observeLinks(document);
      return observeLinks; // Возвращаем для использования в MutationObserver
    }
  }

  // 3. FRUSTUM CULLING
  const cullingObserver = new IntersectionObserver((entries) => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.remove('sc-cull-hidden');
        entry.target.classList.add('sc-cull-visible');
      } else {
        if (entry.target.offsetHeight > 200) {
          entry.target.classList.add('sc-cull-hidden');
          entry.target.classList.remove('sc-cull-visible');
        }
      }
    });
  }, { rootMargin: CONFIG.CULLING_MARGIN });

  // 4. ОПТИМИЗАЦИЯ ИЗОБРАЖЕНИЙ (WebP + Resize)
  async function optimizeImg(img) {
    if (processedImages.has(img) || !img.src || img.src.startsWith('data:')) return;
    processedImages.add(img);
    img.setAttribute('loading', 'lazy');

    const run = window.requestIdleCallback || (cb => setTimeout(cb, 100));
    run(() => {
      if (img.naturalWidth < 100 || img.src.includes('.svg')) return;
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      const max = isMobile ? 640 : CONFIG.MAX_IMAGE_SIDE;
      let w = img.naturalWidth, h = img.naturalHeight;
      if (w > max || h > max) {
        const r = max / Math.max(w, h);
        w *= r; h *= r;
      }
      canvas.width = w; canvas.height = h;
      ctx.drawImage(img, 0, 0, w, h);
      try {
        const data = canvas.toDataURL('image/webp', CONFIG.QUALITY);
        if (data.length < img.src.length) {
          img.removeAttribute('srcset');
          img.src = data;
        }
      } catch(e){}
    });
  }

  // 5. ИНИЦИАЛИЗАЦИЯ
  injectStyles();
  const observeNewLinks = initPrefetcher();

  const observer = new MutationObserver(mutations => {
    mutations.forEach(m => {
      m.addedNodes.forEach(node => {
        if (node.nodeType !== 1) return;
        if (node.tagName === 'IMG') optimizeImg(node);
        node.querySelectorAll?.('img').forEach(optimizeImg);
        
        // Culling для крупных блоков
        if (['SECTION', 'ARTICLE', 'FOOTER', 'HEADER'].includes(node.tagName)) cullingObserver.observe(node);
        node.querySelectorAll?.('section, article, footer').forEach(el => cullingObserver.observe(el));

        // Наблюдение за новыми ссылками (Quicklink)
        if (observeNewLinks) {
            if (node.tagName === 'A') observeNewLinks(node.parentElement);
            else observeNewLinks(node);
        }
      });
    });
  });

  const start = () => {
    document.querySelectorAll('img').forEach(optimizeImg);
    document.querySelectorAll('section, article, footer, header').forEach(el => cullingObserver.observe(el));
    observer.observe(document.documentElement, { childList: true, subtree: true });
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();

})();
