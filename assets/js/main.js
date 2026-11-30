/**
 * Restauracja Zakątek - wspólny skrypt dla wszystkich podstron (czysty JS, bez bibliotek).
 *
 * Moduły (każdy uruchamia się tylko, jeśli na stronie jest jego element):
 *  1. Nagłówek - cień po przewinięciu
 *  2. Menu mobilne
 *  3. Przycisk "do góry"
 *  4. Animacje pojawiania się [data-reveal]
 *  5. Rok w stopce
 *  6. Galeria - filtrowanie
 *  7. Lightbox - podgląd zdjęć [data-lightbox]
 *  8. FAQ - accordion
 *  9. Aktualności - oznaczanie minionych wydarzeń
 */
(function () {
  'use strict';

  document.documentElement.classList.add('js');

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

  /* 1. Nagłówek ------------------------------------------------------ */
  function toggleScrolled() {
    document.body.classList.toggle('scrolled', window.scrollY > 100);
  }
  document.addEventListener('scroll', toggleScrolled, { passive: true });
  toggleScrolled();

  /* 2. Menu mobilne -------------------------------------------------- */
  const navToggle = $('.mobile-nav-toggle');
  const navMenu = $('#navmenu');

  function setMobileNav(open) {
    document.body.classList.toggle('mobile-nav-active', open);
    navToggle.setAttribute('aria-expanded', String(open));
    navToggle.setAttribute('aria-label', open ? 'Zamknij menu' : 'Otwórz menu');
    const icon = $('i', navToggle);
    icon.classList.toggle('bi-list', !open);
    icon.classList.toggle('bi-x', open);
  }

  if (navToggle && navMenu) {
    navToggle.addEventListener('click', () => {
      setMobileNav(!document.body.classList.contains('mobile-nav-active'));
    });

    // Kliknięcie w link lub w przyciemnione tło zamyka menu
    navMenu.addEventListener('click', (e) => {
      if (!document.body.classList.contains('mobile-nav-active')) return;
      if (e.target.closest('a') || e.target === navMenu) setMobileNav(false);
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && document.body.classList.contains('mobile-nav-active')) {
        setMobileNav(false);
        navToggle.focus();
      }
    });

    // Po powiększeniu okna do widoku desktop menu mobilne nie powinno zostać otwarte
    window.matchMedia('(min-width: 1200px)').addEventListener('change', (mq) => {
      if (mq.matches) setMobileNav(false);
    });
  }

  /* 3. Przycisk "do góry" -------------------------------------------- */
  const scrollTopBtn = $('.scroll-top');
  if (scrollTopBtn) {
    const toggleScrollTop = () => scrollTopBtn.classList.toggle('active', window.scrollY > 100);
    scrollTopBtn.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
    document.addEventListener('scroll', toggleScrollTop, { passive: true });
    toggleScrollTop();
  }

  /* 4. Animacje pojawiania się --------------------------------------- */
  const revealItems = $$('[data-reveal]');
  if ('IntersectionObserver' in window) {
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        }
      });
    }, { rootMargin: '0px 0px -60px 0px' });
    revealItems.forEach((el) => observer.observe(el));
  } else {
    revealItems.forEach((el) => el.classList.add('is-visible'));
  }

  /* 5. Rok w stopce -------------------------------------------------- */
  const currentYear = $('#current-year');
  if (currentYear) currentYear.textContent = new Date().getFullYear();

  /* 6. Galeria - filtrowanie ------------------------------------------
   * Przyciski: <button data-filter="dania"> (lub "all")
   * Elementy:  <li class="gallery-item" data-category="dania">
   * Filtr można też wybrać adresem, np. galeria.html#sale
   */
  const filterBar = $('.gallery-filters');
  const galleryItems = $$('.gallery-item');

  if (filterBar && galleryItems.length) {
    const buttons = $$('[data-filter]', filterBar);
    const emptyInfo = $('.gallery-empty');

    // Liczniki zdjęć przy przyciskach
    buttons.forEach((btn) => {
      const count = $('.count', btn);
      if (!count) return;
      const f = btn.dataset.filter;
      count.textContent = f === 'all'
        ? galleryItems.length
        : galleryItems.filter((item) => item.dataset.category === f).length;
    });

    const applyFilter = (filter) => {
      if (!buttons.some((b) => b.dataset.filter === filter)) filter = 'all';
      let visible = 0;
      buttons.forEach((btn) => btn.setAttribute('aria-pressed', String(btn.dataset.filter === filter)));
      galleryItems.forEach((item) => {
        const show = filter === 'all' || item.dataset.category === filter;
        item.hidden = !show;
        if (show) visible++;
      });
      if (emptyInfo) emptyInfo.hidden = visible > 0;
    };

    buttons.forEach((btn) => btn.addEventListener('click', () => {
      applyFilter(btn.dataset.filter);
      const hash = btn.dataset.filter === 'all' ? '' : '#' + btn.dataset.filter;
      history.replaceState(null, '', location.pathname + location.search + hash);
    }));

    applyFilter(location.hash.slice(1) || 'all');
  }

  /* 7. Lightbox -------------------------------------------------------
   * Każdy link <a href="duze-zdjecie.jpg" data-lightbox="nazwa-grupy" data-caption="Opis">
   * otwiera podgląd. Strzałki przechodzą między widocznymi zdjęciami tej samej grupy.
   * Obsługa: klik, klawiatura (← → Esc), przesunięcie palcem.
   */
  const lightboxLinks = $$('[data-lightbox]');

  if (lightboxLinks.length && typeof HTMLDialogElement === 'function') {
    const dialog = document.createElement('dialog');
    dialog.className = 'lightbox';
    dialog.setAttribute('aria-label', 'Podgląd zdjęcia');
    dialog.innerHTML = `
      <span class="lightbox-counter" aria-live="polite"></span>
      <button type="button" class="lightbox-close" aria-label="Zamknij podgląd"><i class="bi bi-x-lg"></i></button>
      <button type="button" class="lightbox-prev" aria-label="Poprzednie zdjęcie"><i class="bi bi-chevron-left"></i></button>
      <figure>
        <img src="" alt="">
        <figcaption></figcaption>
      </figure>
      <button type="button" class="lightbox-next" aria-label="Następne zdjęcie"><i class="bi bi-chevron-right"></i></button>`;
    document.body.appendChild(dialog);

    const img = $('img', dialog);
    const caption = $('figcaption', dialog);
    const counter = $('.lightbox-counter', dialog);
    const prevBtn = $('.lightbox-prev', dialog);
    const nextBtn = $('.lightbox-next', dialog);
    let group = [];
    let index = 0;
    let opener = null;

    const show = (i) => {
      index = (i + group.length) % group.length;
      const link = group[index];
      const thumb = $('img', link);
      img.src = link.getAttribute('href');
      img.alt = thumb ? thumb.alt : '';
      caption.textContent = link.dataset.caption || (thumb ? thumb.alt : '');
      counter.textContent = group.length > 1 ? `${index + 1} / ${group.length}` : '';
      prevBtn.hidden = nextBtn.hidden = group.length < 2;
      // restart animacji wejścia
      img.style.animation = 'none';
      void img.offsetWidth;
      img.style.animation = '';
    };

    const open = (link) => {
      const name = link.dataset.lightbox;
      group = lightboxLinks.filter((a) => a.dataset.lightbox === name && !a.closest('[hidden]'));
      opener = link;
      show(group.indexOf(link));
      dialog.showModal();
      document.body.style.overflow = 'hidden';
    };

    const close = () => dialog.close();

    dialog.addEventListener('close', () => {
      document.body.style.overflow = '';
      img.src = '';
      if (opener) opener.focus();
    });

    lightboxLinks.forEach((link) => link.addEventListener('click', (e) => {
      e.preventDefault();
      open(link);
    }));

    $('.lightbox-close', dialog).addEventListener('click', close);
    prevBtn.addEventListener('click', () => show(index - 1));
    nextBtn.addEventListener('click', () => show(index + 1));

    // Klik w ciemne tło (poza zdjęciem i przyciskami) zamyka podgląd
    dialog.addEventListener('click', (e) => {
      if (e.target === dialog || e.target.tagName === 'FIGURE') close();
    });

    dialog.addEventListener('keydown', (e) => {
      if (group.length < 2) return;
      if (e.key === 'ArrowLeft') show(index - 1);
      if (e.key === 'ArrowRight') show(index + 1);
    });

    let touchX = null;
    dialog.addEventListener('touchstart', (e) => { touchX = e.changedTouches[0].clientX; }, { passive: true });
    dialog.addEventListener('touchend', (e) => {
      if (touchX === null || group.length < 2) return;
      const dx = e.changedTouches[0].clientX - touchX;
      if (Math.abs(dx) > 50) show(dx > 0 ? index - 1 : index + 1);
      touchX = null;
    });
  }

  /* 8. FAQ - accordion ------------------------------------------------
   * <div class="faq-item" id="...">
   *   <h3><button class="faq-question" aria-expanded="false" aria-controls="X">Pytanie</button></h3>
   *   <div class="faq-answer" id="X" role="region">...</div>
   * </div>
   * Link do konkretnego pytania (np. faq.html#zaliczka) od razu je rozwija.
   */
  const faqItems = $$('.faq-item');

  if (faqItems.length) {
    const setOpen = (item, isOpen) => {
      item.classList.toggle('is-open', isOpen);
      $('.faq-question', item).setAttribute('aria-expanded', String(isOpen));
    };

    faqItems.forEach((item) => {
      $('.faq-question', item).addEventListener('click', () => {
        setOpen(item, !item.classList.contains('is-open'));
      });
    });

    const toggleAll = $('[data-faq-toggle-all]');
    if (toggleAll) {
      toggleAll.addEventListener('click', () => {
        const openAll = faqItems.some((item) => !item.classList.contains('is-open'));
        faqItems.forEach((item) => setOpen(item, openAll));
        toggleAll.textContent = openAll ? 'Zwiń wszystkie' : 'Rozwiń wszystkie';
      });
    }

    const openFromHash = () => {
      const target = location.hash && document.getElementById(location.hash.slice(1));
      if (target && target.classList.contains('faq-item')) {
        setOpen(target, true);
        target.scrollIntoView({ block: 'center' });
      }
    };
    window.addEventListener('hashchange', openFromHash);
    openFromHash();
  }

  /* 9. Aktualności -----------------------------------------------------
   * <article class="event-card" data-date="2026-12-31"> - data zakończenia wydarzenia.
   * Po tej dacie karta dostaje wygląd "Zakończone" i trafia na koniec listy.
   * Kontener z data-events-upcoming="3" (np. na stronie głównej) pokazuje
   * tylko 3 najbliższe nadchodzące wydarzenia.
   */
  const eventCards = $$('.event-card[data-date]');

  if (eventCards.length) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    eventCards.forEach((card) => {
      const [y, m, d] = card.dataset.date.split('-').map(Number);
      if (new Date(y, m - 1, d) < today) {
        card.classList.add('is-past');
        const badge = $('.event-badge', card);
        if (badge) badge.textContent = 'Zakończone';
        const col = card.parentElement;
        // przenieś minione wydarzenie na koniec listy
        if (col && col.parentElement && !col.closest('[data-events-upcoming]')) col.parentElement.appendChild(col);
      }
    });

    $$('[data-events-upcoming]').forEach((list) => {
      const limit = Number(list.dataset.eventsUpcoming) || 3;
      let shown = 0;
      Array.from(list.children).forEach((col) => {
        const card = $('.event-card', col);
        const visible = card && !card.classList.contains('is-past') && shown < limit;
        col.hidden = !visible;
        if (visible) shown++;
      });
    });
  }
})();
