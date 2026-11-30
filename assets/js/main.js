/**
 * Restauracja Zakątek - wspólny skrypt dla wszystkich podstron (czysty JS, bez bibliotek).
 *
 * Moduły (każdy uruchamia się tylko, jeśli na stronie jest jego element):
 *  1. Przewijanie - cień nagłówka i przycisk "do góry"
 *  2. Menu mobilne
 *  3. Animacje pojawiania się [data-reveal]
 *  4. Rok w stopce
 *  5. Galeria - filtrowanie
 *  6. Lightbox - podgląd zdjęć [data-lightbox]
 *  7. FAQ - accordion
 *  8. Aktualności - oznaczanie minionych wydarzeń
 *
 * Klasę .js na <html> dodaje krótki skrypt w <head> (_src/layout.html), zanim strona
 * się wyświetli - dzięki temu style zależne od JS (np. zwinięte FAQ) nie migają przy ładowaniu.
 */
(function () {
  'use strict';

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
  const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* 1. Przewijanie ------------------------------------------------------
   * Jedna obsługa zdarzenia scroll: cień pod nagłówkiem i widoczność przycisku "do góry".
   */
  const scrollTopBtn = $('.scroll-top');

  function onScroll() {
    const scrolled = window.scrollY > 100;
    document.body.classList.toggle('scrolled', scrolled);
    if (scrollTopBtn) scrollTopBtn.classList.toggle('active', scrolled);
  }

  document.addEventListener('scroll', onScroll, { passive: true });
  onScroll();

  if (scrollTopBtn) {
    scrollTopBtn.addEventListener('click', () => window.scrollTo({ top: 0, behavior: 'smooth' }));
  }

  /* 2. Menu mobilne -------------------------------------------------- */
  const navToggle = $('.mobile-nav-toggle');
  const navMenu = $('#navmenu');

  if (navToggle && navMenu) {
    const navIcon = $('i', navToggle);
    const isNavOpen = () => document.body.classList.contains('mobile-nav-active');

    const setMobileNav = (open) => {
      document.body.classList.toggle('mobile-nav-active', open);
      navToggle.setAttribute('aria-expanded', String(open));
      navToggle.setAttribute('aria-label', open ? 'Zamknij menu' : 'Otwórz menu');
      if (navIcon) {
        navIcon.classList.toggle('bi-list', !open);
        navIcon.classList.toggle('bi-x', open);
      }
    };

    navToggle.addEventListener('click', () => setMobileNav(!isNavOpen()));

    // Kliknięcie w link lub w przyciemnione tło zamyka menu
    navMenu.addEventListener('click', (e) => {
      if (isNavOpen() && (e.target.closest('a') || e.target === navMenu)) setMobileNav(false);
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && isNavOpen()) {
        setMobileNav(false);
        navToggle.focus();
      }
    });

    // Po powiększeniu okna do widoku desktop menu mobilne nie powinno zostać otwarte
    window.matchMedia('(min-width: 1200px)').addEventListener('change', (mq) => {
      if (mq.matches) setMobileNav(false);
    });
  }

  /* 3. Animacje pojawiania się --------------------------------------- */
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

  /* 4. Rok w stopce -------------------------------------------------- */
  const currentYear = $('#current-year');
  if (currentYear) currentYear.textContent = new Date().getFullYear();

  /* 5. Galeria - filtrowanie ------------------------------------------
   * Przyciski: <button data-filter="dania"> (lub "all")
   * Elementy:  <li class="gallery-item" data-category="dania">
   * Filtr można też wybrać adresem, np. galeria.html#sale
   */
  const filterBar = $('.gallery-filters');
  const galleryItems = $$('.gallery-item');

  if (filterBar && galleryItems.length) {
    const buttons = $$('[data-filter]', filterBar);
    const emptyInfo = $('.gallery-empty');
    const matches = (item, filter) => filter === 'all' || item.dataset.category === filter;

    // Liczniki zdjęć przy przyciskach
    buttons.forEach((btn) => {
      const count = $('.count', btn);
      if (count) count.textContent = galleryItems.filter((item) => matches(item, btn.dataset.filter)).length;
    });

    const applyFilter = (filter) => {
      if (!buttons.some((b) => b.dataset.filter === filter)) filter = 'all';
      buttons.forEach((btn) => btn.setAttribute('aria-pressed', String(btn.dataset.filter === filter)));
      galleryItems.forEach((item) => { item.hidden = !matches(item, filter); });
      if (emptyInfo) emptyInfo.hidden = galleryItems.some((item) => !item.hidden);
    };

    buttons.forEach((btn) => btn.addEventListener('click', () => {
      applyFilter(btn.dataset.filter);
      const hash = btn.dataset.filter === 'all' ? '' : '#' + btn.dataset.filter;
      history.replaceState(null, '', location.pathname + location.search + hash);
    }));

    applyFilter(location.hash.slice(1) || 'all');
  }

  /* 6. Lightbox -------------------------------------------------------
   * Każdy link <a href="duze-zdjecie.jpg" data-lightbox="nazwa-grupy" data-caption="Opis">
   * otwiera podgląd. Strzałki przechodzą między widocznymi zdjęciami tej samej grupy.
   * Obsługa: klik, klawiatura (← → Esc), przesunięcie palcem.
   * Bez obsługi <dialog> link po prostu otwiera zdjęcie.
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
      <figure class="lightbox-figure">
        <img alt="">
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

    // Animacja wejścia zdjęcia (Web Animations API - bez wymuszania przeliczenia układu strony)
    const animateIn = () => {
      if (prefersReducedMotion() || !img.animate) return;
      img.animate(
        [{ opacity: 0, transform: 'scale(0.97)' }, { opacity: 1, transform: 'none' }],
        { duration: 250, easing: 'ease-out' }
      );
    };

    const show = (i) => {
      index = (i + group.length) % group.length;
      const link = group[index];
      const thumb = $('img', link);
      img.src = link.getAttribute('href');
      img.alt = thumb ? thumb.alt : '';
      caption.textContent = link.dataset.caption || img.alt;
      counter.textContent = group.length > 1 ? `${index + 1} / ${group.length}` : '';
      prevBtn.hidden = nextBtn.hidden = group.length < 2;
      animateIn();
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
      img.removeAttribute('src');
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
      if (e.target === dialog || e.target.classList.contains('lightbox-figure')) close();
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

  /* 7. FAQ - accordion ------------------------------------------------
   * <div class="faq-item" id="...">
   *   <h3><button class="faq-question" aria-expanded="false" aria-controls="faq-a-...">Pytanie</button></h3>
   *   <div class="faq-answer" id="faq-a-...">...</div>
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

  /* 8. Aktualności -----------------------------------------------------
   * <div class="event-col ..."><article class="event-card" data-date="2026-12-31">...</article></div>
   * data-date to dzień zakończenia wydarzenia. Po tej dacie karta dostaje wygląd "Zakończone"
   * i jej kolumna (.event-col) trafia na koniec listy.
   * Kontener z data-events-upcoming="3" (strona główna) pokazuje tylko 3 najbliższe nadchodzące.
   */
  const eventCards = $$('.event-card[data-date]');

  if (eventCards.length) {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    eventCards.forEach((card) => {
      const [y, m, d] = card.dataset.date.split('-').map(Number);
      if (!(new Date(y, m - 1, d) < today)) return;

      card.classList.add('is-past');
      const badge = $('.event-badge', card);
      if (badge) badge.textContent = 'Zakończone';

      const col = card.closest('.event-col');
      if (col && !col.closest('[data-events-upcoming]')) col.parentElement.appendChild(col);
    });

    $$('[data-events-upcoming]').forEach((list) => {
      const limit = Number(list.dataset.eventsUpcoming) || 3;
      let shown = 0;
      $$('.event-col', list).forEach((col) => {
        const visible = !$('.event-card', col).classList.contains('is-past') && shown < limit;
        col.hidden = !visible;
        if (visible) shown++;
      });
    });
  }
})();
