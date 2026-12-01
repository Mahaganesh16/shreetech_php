/**
 * Shree Tech - Core JavaScript & Full Animation Engine
 * Faithfully ported from Next.js & Framer Motion to native Vanilla JS
 */

function initShreeTech() {
  if (window.__shreeTechInitialized) return;
  window.__shreeTechInitialized = true;

  const runSafe = (fn) => {
    try {
      fn();
    } catch (err) {
      if (typeof console !== 'undefined' && console.warn) {
        console.warn('ShreeTech module skipped:', err);
      }
    }
  };

  const shouldReduceMotion = () => {
    if (typeof window.__shreeShouldReduceMotion === 'function') {
      return window.__shreeShouldReduceMotion();
    }
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  };

  const shouldPauseShowcase = () => {
    if (typeof window.__shreeShouldPauseShowcase === 'function') {
      return window.__shreeShouldPauseShowcase();
    }
    return document.documentElement.getAttribute('data-motion-override') === 'off';
  };

  // Pointer-type tracking so 2-in-1 / touch laptops retain mouse hover while touch taps avoid sticky hover
  let lastTouchPointerAt = 0;
  const setLastPointerType = (pointerType) => {
    if (!pointerType) return;
    if (pointerType === 'touch') {
      lastTouchPointerAt = performance.now();
    } else if (performance.now() - lastTouchPointerAt < 900) {
      return;
    }
    if (document.documentElement.getAttribute('data-last-pointer') !== pointerType) {
      document.documentElement.setAttribute('data-last-pointer', pointerType);
    }
  };
  const isLastPointerTouch = () => document.documentElement.getAttribute('data-last-pointer') === 'touch';
  if ('PointerEvent' in window) {
    window.addEventListener('pointerdown', (e) => {
      setLastPointerType(e.pointerType || 'mouse');
    }, { passive: true, capture: true });
    window.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'mouse' || e.pointerType === 'pen') {
        setLastPointerType(e.pointerType);
      }
    }, { passive: true });
  } else {
    window.addEventListener('touchstart', () => setLastPointerType('touch'), { passive: true, capture: true });
    window.addEventListener('mousemove', () => setLastPointerType('mouse'), { passive: true });
  }

  const smoothScrollToY = (topY) => {
    const safeTop = Math.max(0, topY);
    try {
      window.scrollTo({ top: safeTop, behavior: shouldReduceMotion() ? 'auto' : 'smooth' });
    } catch (_) {
      window.scrollTo(0, safeTop);
    }
  };

  const isRealMouseWheel = (e) => {
    if (!e || e.ctrlKey) return false;
    if (e.deltaMode === 1 || e.deltaMode === 2) return true;
    if (e.deltaX !== 0 && !e.shiftKey) return false;
    const absY = Math.abs(e.deltaY || 0);
    if (absY < 45) return false;
    if (!Number.isInteger(e.deltaY)) return false;
    if (typeof e.wheelDeltaY === 'number' && e.wheelDeltaY !== 0) {
      return Math.abs(e.wheelDeltaY) % 120 === 0;
    }
    return absY >= 80 && (absY % 50 === 0 || absY % 40 === 0);
  };

  // 0. Initialize Lenis Smooth Scroll Engine (Desktop non-touch wheel only; mobile uses native inertia scroll)
  let lenis = window.__lenis || null;
  let wakeLenis = () => { };
  const shouldUseLenis = () => window.innerWidth >= 1024 && !isLastPointerTouch();
  if (!lenis && typeof Lenis !== 'undefined' && typeof ResizeObserver !== 'undefined' && !shouldReduceMotion()) {
    try {
      lenis = new Lenis({
        lerp: 0.14,
        wheelMultiplier: 1.0,
        touchMultiplier: 1.2,
        smoothWheel: true,
        syncTouch: false,
        autoRaf: false,
        virtualScroll: (data) => {
          if (!shouldUseLenis()) {
            if (lenis && lenis.isScrolling === 'smooth') {
              lenis.reset();
            }
            return false;
          }
          const e = data && data.event;
          if (e && e.type === 'wheel') {
            const allow = isRealMouseWheel(e);
            if (!allow && lenis && lenis.isScrolling === 'smooth') {
              lenis.reset();
            }
            return allow;
          }
          return true;
        },
      });

      // Prevent per-frame html.className mutations that trigger runtime CSS MutationObservers
      lenis.updateClassName = function () { };
      document.documentElement.classList.add('lenis');

      let lenisRafId = null;
      let idleUntil = 0;

      const cancelLenisSmooth = () => {
        if (lenisRafId) {
          cancelAnimationFrame(lenisRafId);
          lenisRafId = null;
        }
        idleUntil = 0;
        if (lenis && lenis.isScrolling === 'smooth') {
          lenis.reset();
        }
      };

      const tickLenis = (time) => {
        lenisRafId = null;
        if (!lenis || document.hidden) return;
        lenis.raf(time);
        const atBottomSettled = typeof lenis.limit === 'number' && lenis.scroll >= lenis.limit - 0.5 && Math.abs(lenis.velocity || 0) < 0.05;
        if (atBottomSettled) {
          idleUntil = Math.min(idleUntil, time + 80);
        }
        if ((lenis.animate && lenis.animate.isRunning) || lenis.isScrolling || time < idleUntil) {
          lenisRafId = requestAnimationFrame(tickLenis);
        }
      };

      wakeLenis = (holdMs = 450) => {
        if (!lenis || document.hidden || shouldReduceMotion() || !shouldUseLenis()) return;
        idleUntil = Math.max(idleUntil, performance.now() + holdMs);
        if (!lenisRafId) {
          lenisRafId = requestAnimationFrame(tickLenis);
        }
      };

      // Wrap programmatic scrollTo so anchor/back-to-top jumps automatically start Lenis RAF
      const rawScrollTo = lenis.scrollTo.bind(lenis);
      lenis.scrollTo = (...args) => {
        wakeLenis(1400);
        return rawScrollTo(...args);
      };

      window.addEventListener('touchstart', cancelLenisSmooth, { passive: true, capture: true });
      window.addEventListener('wheel', (e) => {
        if (shouldUseLenis() && isRealMouseWheel(e)) {
          wakeLenis(600);
        } else {
          cancelLenisSmooth();
        }
      }, { passive: true });
      window.addEventListener('keydown', (e) => {
        if (['ArrowUp', 'ArrowDown', 'PageUp', 'PageDown', 'Home', 'End', ' '].includes(e.key)) {
          wakeLenis(300);
        }
      }, { passive: true });
      window.addEventListener('pointerdown', (e) => {
        if (e.pointerType === 'touch') {
          cancelLenisSmooth();
        } else if (e.clientX >= document.documentElement.clientWidth - 20) {
          wakeLenis(350);
        }
      }, { passive: true });
      window.addEventListener('hashchange', () => wakeLenis(600), { passive: true });
      window.addEventListener('resize', () => {
        if (!shouldUseLenis()) {
          cancelLenisSmooth();
        } else {
          wakeLenis(300);
        }
      }, { passive: true });
      document.addEventListener('visibilitychange', () => {
        if (document.hidden && lenisRafId) {
          cancelAnimationFrame(lenisRafId);
          lenisRafId = null;
        }
      });

      window.__lenis = lenis;
    } catch (_) {
      lenis = null;
    }
  }

  // 0.1 Initialize Lucide Icons (Safe even if DOM icons update after defer load)
  runSafe(() => {
    if (typeof lucide !== 'undefined') {
      lucide.createIcons();
    }
  });

  // =========================================================================
  // 1. SCROLL-TRIGGERED ENTRANCE REVEAL ENGINE (FRAMER MOTION EQUIVALENT)
  // =========================================================================
  const revealElements = document.querySelectorAll(
    '.reveal-init, .reveal-up, .reveal-left, .reveal-right'
  );

  function revealAllNow() {
    revealElements.forEach((el) => {
      if (el.getAttribute('data-revealed') !== 'true') {
        el.setAttribute('data-revealed', 'true');
      }
    });
  }

  if (shouldReduceMotion() || !('IntersectionObserver' in window) || revealElements.length === 0) {
    revealAllNow();
  } else {
    const revealObserver = new IntersectionObserver(
      (entries, observer) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.setAttribute('data-revealed', 'true');
            observer.unobserve(entry.target);
          }
        });
      },
      {
        threshold: 0,
        rootMargin: '120px 0px 80px 0px',
      }
    );

    revealElements.forEach((el) => {
      const rect = el.getBoundingClientRect();
      if (rect.top < window.innerHeight + 150 && rect.bottom > -100) {
        el.setAttribute('data-revealed', 'true');
      } else {
        revealObserver.observe(el);
      }
    });

    // Safety fallback: ensure cards are never stuck invisible
    setTimeout(revealAllNow, 500);
  }

  // =========================================================================
  // 2. DYNAMIC CURSOR SPOTLIGHT ON CARDS (POINTER-AWARE, ZERO LAYOUT THRASH)
  // =========================================================================
  runSafe(() => {
    const spotlightCards = document.querySelectorAll('.glass-card:not(.flip-card-front):not(.flip-card-back)');
    spotlightCards.forEach((card) => {
      let spotlight = card.querySelector('.card-spotlight-layer');
      if (!spotlight) {
        spotlight = document.createElement('div');
        spotlight.className = 'card-spotlight-layer pointer-events-none absolute inset-0';
        spotlight.style.position = 'absolute';
        card.prepend(spotlight);
      }

      let cachedRect = null;
      let rafPending = false;
      let pointerX = 0;
      let pointerY = 0;

      card.addEventListener('pointerenter', (e) => {
        if (e.pointerType === 'touch' || isLastPointerTouch() || shouldReduceMotion()) return;
        cachedRect = card.getBoundingClientRect();
      }, { passive: true });

      card.addEventListener('pointermove', (e) => {
        if (e.pointerType === 'touch' || isLastPointerTouch() || shouldReduceMotion()) return;
        pointerX = e.clientX;
        pointerY = e.clientY;
        if (rafPending) return;
        rafPending = true;
        requestAnimationFrame(() => {
          rafPending = false;
          if (isLastPointerTouch() || shouldReduceMotion()) return;
          const rect = cachedRect || card.getBoundingClientRect();
          cachedRect = rect;
          const x = pointerX - rect.left;
          const y = pointerY - rect.top;
          spotlight.style.background = `radial-gradient(350px circle at ${x.toFixed(1)}px ${y.toFixed(1)}px, rgba(255, 107, 0, 0.12), transparent 75%)`;
          spotlight.style.opacity = '1';
        });
      }, { passive: true });

      const clearSpotlight = () => {
        cachedRect = null;
        spotlight.style.opacity = '0';
      };
      card.addEventListener('pointerleave', clearSpotlight, { passive: true });
      card.addEventListener('pointercancel', clearSpotlight, { passive: true });
    });
  });

  // =========================================================================
  // 3. HARDWARE-ACCELERATED 3D CARD FLIP ON CLICK / TOUCH
  // =========================================================================
  const flipCardWrappers = document.querySelectorAll('.flip-card-wrapper');
  flipCardWrappers.forEach((wrapper) => {
    let touchStartX = 0;
    let touchStartY = 0;
    let lastTouchTime = 0;
    let lastFlipToggle = 0;

    const toggleFlip = (e) => {
      if (e.target.closest('a') || e.target.closest('button')) {
        return;
      }
      const now = performance.now();
      if (now - lastFlipToggle < 400) return;
      lastFlipToggle = now;

      const inner = wrapper.querySelector('.flip-card-inner');
      if (inner) {
        const nextState = inner.getAttribute('data-flipped') !== 'true';
        if (nextState) {
          inner.setAttribute('data-flipped', 'true');
        } else {
          inner.removeAttribute('data-flipped');
        }
      }
    };

    wrapper.addEventListener('touchstart', (e) => {
      lastTouchTime = performance.now();
      if (e.touches && e.touches[0]) {
        touchStartX = e.touches[0].clientX;
        touchStartY = e.touches[0].clientY;
      }
    }, { passive: true });

    wrapper.addEventListener('touchend', (e) => {
      if (e.changedTouches && e.changedTouches[0]) {
        const dx = Math.abs(e.changedTouches[0].clientX - touchStartX);
        const dy = Math.abs(e.changedTouches[0].clientY - touchStartY);
        if (dx < 10 && dy < 10) {
          toggleFlip(e);
        }
      }
    }, { passive: true });

    wrapper.addEventListener('click', (e) => {
      const noHoverDevice = !!(window.matchMedia && window.matchMedia('(hover: none)').matches);
      const isTouchTap = isLastPointerTouch() || noHoverDevice || e.detail === 0 || (performance.now() - lastTouchTime < 800);
      if (!isTouchTap) return;
      toggleFlip(e);
    });
  });

  // =========================================================================
  // 4. HERO ROTATING HEADLINE (PURE GPU TRANSFORM + VISIBILITY GATED)
  // =========================================================================
  const rotatingPhrases = [
    'Move Businesses Forward.',
    'Move Design Forward.'
  ];
  const phraseEl = document.getElementById('hero-rotating-phrase');
  let isHeroInView = true;
  if (phraseEl) {
    let pIdx = 0;
    let phraseTimer = null;
    const runPhraseStep = () => {
      if (document.hidden || !isHeroInView || shouldPauseShowcase()) return;
      pIdx = (pIdx + 1) % rotatingPhrases.length;
      phraseEl.style.transition = 'transform 0.36s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.36s ease';
      phraseEl.style.opacity = '0';
      phraseEl.style.transform = 'translate3d(0, 12px, 0)';

      setTimeout(() => {
        phraseEl.textContent = rotatingPhrases[pIdx];
        phraseEl.style.opacity = '1';
        phraseEl.style.transform = 'translate3d(0, 0, 0)';
      }, 360);
    };
    if (!shouldPauseShowcase()) {
      phraseTimer = setInterval(runPhraseStep, 3400);
    }
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && !phraseTimer && !shouldPauseShowcase()) {
        phraseTimer = setInterval(runPhraseStep, 3400);
      } else if (document.hidden && phraseTimer) {
        clearInterval(phraseTimer);
        phraseTimer = null;
      }
    });
  }

  // =========================================================================
  // 5. NAVBAR SCROLL HIDE/SHOW & MOBILE MENU TOGGLE
  // =========================================================================
  const header = document.getElementById('main-header') || document.querySelector('header');
  const mobileToggle = document.getElementById('mobile-menu-toggle');
  const mobileMenu = document.getElementById('mobile-menu');
  let lastHeaderScrollY = Math.max(0, window.scrollY || 0);
  let lastHeaderHidden = null;
  let headerScrollAccum = 0;
  let lastHeaderViewportW = window.innerWidth;
  let lastHeaderViewportH = window.innerHeight;
  let headerResizeCooldownUntil = 0;

  window.addEventListener('resize', () => {
    const nextW = window.innerWidth;
    const nextH = window.innerHeight;
    if (nextW === lastHeaderViewportW && nextH !== lastHeaderViewportH) {
      headerResizeCooldownUntil = performance.now() + 350;
    }
    lastHeaderViewportW = nextW;
    lastHeaderViewportH = nextH;
  }, { passive: true });

  const setMobileMenuOpen = (open) => {
    if (!mobileMenu) return;
    if (open) {
      mobileMenu.classList.remove('hidden');
    } else {
      mobileMenu.classList.add('hidden');
    }
    if (mobileToggle) {
      mobileToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      const openIcon = mobileToggle.querySelector('.mobile-icon-open');
      const closeIcon = mobileToggle.querySelector('.mobile-icon-close');
      if (openIcon && closeIcon) {
        openIcon.classList.toggle('hidden', open);
        closeIcon.classList.toggle('hidden', !open);
      }
    }
  };

  const setHeaderHidden = (hidden) => {
    if (!header || hidden === lastHeaderHidden) return;
    lastHeaderHidden = hidden;
    headerScrollAccum = 0;
    if (hidden) {
      header.setAttribute('data-nav-hidden', 'true');
      setMobileMenuOpen(false);
    } else {
      header.removeAttribute('data-nav-hidden');
    }
  };

  const updateHeaderScroll = (scrollPos) => {
    const rawY = typeof scrollPos === 'number' ? scrollPos : (window.scrollY || window.pageYOffset || 0);
    const y = Math.max(0, rawY);

    if (mobileMenu && !mobileMenu.classList.contains('hidden')) {
      setHeaderHidden(false);
      lastHeaderScrollY = y;
      headerScrollAccum = 0;
      return;
    }

    const delta = y - lastHeaderScrollY;
    lastHeaderScrollY = y;

    if (y <= 40) {
      headerScrollAccum = 0;
      setHeaderHidden(false);
      return;
    }

    // Never hide header during mobile URL-bar height changes or at the document bottom,
    // while allowing deliberate upward swipes out of the footer to reveal smoothly.
    const maxScroll = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
    const nearBottom = maxScroll > 120 && y >= maxScroll - 24;
    const inResizeCooldown = performance.now() < headerResizeCooldownUntil;

    if ((nearBottom || inResizeCooldown) && delta >= 0) {
      if (nearBottom) headerScrollAccum = 0;
      return;
    }

    if ((delta > 0 && headerScrollAccum < 0) || (delta < 0 && headerScrollAccum > 0)) {
      headerScrollAccum = delta;
    } else {
      headerScrollAccum += delta;
    }

    const revealThreshold = nearBottom ? -22 : -14;
    if (!nearBottom && !inResizeCooldown && headerScrollAccum > 18) {
      setHeaderHidden(true);
    } else if (headerScrollAccum < revealThreshold) {
      setHeaderHidden(false);
    }
  };
  updateHeaderScroll();

  if (mobileToggle && mobileMenu) {
    mobileToggle.addEventListener('click', (e) => {
      e.stopPropagation();
      const isOpen = !mobileMenu.classList.contains('hidden');
      setMobileMenuOpen(!isOpen);
    });

    // Close when clicking outside
    document.addEventListener('click', (e) => {
      if (!mobileMenu.classList.contains('hidden')) {
        if (!mobileMenu.contains(e.target) && !mobileToggle.contains(e.target)) {
          setMobileMenuOpen(false);
        }
      }
    });

    // Close on resize to desktop (>= 1024px)
    window.addEventListener('resize', () => {
      if (window.innerWidth >= 1024 && !mobileMenu.classList.contains('hidden')) {
        setMobileMenuOpen(false);
      }
    });
  }

  // =========================================================================
  // 7. TESTIMONIALS AUTO-DRIFT WITH MULTI-MODE INTERACTION
  // =========================================================================
  const testTrack = document.getElementById('testimonials-track');
  const btnPrev = document.getElementById('testimonials-prev');
  const btnNext = document.getElementById('testimonials-next');

  if (testTrack) {
    let isHovered = false;
    let isInteracting = false;
    let isVisible = false;
    let interactionTimeout = null;

    testTrack.addEventListener('mouseenter', () => { isHovered = true; });
    testTrack.addEventListener('mouseleave', () => { isHovered = false; });
    testTrack.addEventListener('touchstart', () => { isHovered = true; }, { passive: true });
    testTrack.addEventListener('touchend', () => { isHovered = false; });

    let driftRafId = null;
    let mobileSlideTimer = null;
    let cachedHalfScrollWidth = testTrack.scrollWidth / 2;
    let virtualScrollLeft = testTrack.scrollLeft;
    const isMobileTrack = () => window.innerWidth < 640;

    testTrack.addEventListener('scroll', () => {
      if (isHovered || isInteracting || isMobileTrack()) {
        virtualScrollLeft = testTrack.scrollLeft;
      }
    }, { passive: true });

    const stepDrift = () => {
      driftRafId = null;
      if (!isVisible || shouldPauseShowcase() || document.hidden || isMobileTrack()) return;
      if (!isHovered && !isInteracting && testTrack) {
        virtualScrollLeft += 0.85;
        if (cachedHalfScrollWidth > 0 && virtualScrollLeft >= cachedHalfScrollWidth) {
          virtualScrollLeft -= cachedHalfScrollWidth;
        }
        testTrack.scrollLeft = virtualScrollLeft;
      }
      driftRafId = requestAnimationFrame(stepDrift);
    };

    const startDrift = () => {
      if (shouldPauseShowcase() || !isVisible || document.hidden) return;
      if (isMobileTrack()) {
        stopDrift();
        if (!mobileSlideTimer) {
          mobileSlideTimer = setInterval(() => {
            if (isVisible && !document.hidden && !isHovered && !isInteracting && isMobileTrack() && !shouldPauseShowcase()) {
              nudgeTrack('right', true);
            }
          }, 5000);
        }
        return;
      }
      if (mobileSlideTimer) {
        clearInterval(mobileSlideTimer);
        mobileSlideTimer = null;
      }
      if (!driftRafId) {
        driftRafId = requestAnimationFrame(stepDrift);
      }
    };

    const stopDrift = () => {
      if (driftRafId) {
        cancelAnimationFrame(driftRafId);
        driftRafId = null;
      }
      if (mobileSlideTimer && (!isVisible || document.hidden || !isMobileTrack())) {
        clearInterval(mobileSlideTimer);
        mobileSlideTimer = null;
      }
    };

    window.addEventListener('resize', () => {
      cachedHalfScrollWidth = testTrack.scrollWidth / 2;
      if (isVisible) startDrift();
    }, { passive: true });

    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        stopDrift();
      } else if (isVisible) {
        startDrift();
      }
    });

    const testSection = document.getElementById('testimonials');
    const syncTestimonialsVisibility = () => {
      if (!testSection) return;
      const r = testSection.getBoundingClientRect();
      const vh = window.innerHeight || document.documentElement.clientHeight || 800;
      const nextVis = r.width > 0 && r.top < vh + 140 && r.bottom > -140;
      if (nextVis !== isVisible) {
        isVisible = nextVis;
        if (isVisible) startDrift();
        else stopDrift();
      }
    };
    if ('IntersectionObserver' in window && testSection) {
      const io = new IntersectionObserver((entries) => {
        const latest = entries[entries.length - 1];
        isVisible = latest.isIntersecting;
        if (isVisible) {
          startDrift();
        } else {
          stopDrift();
        }
      }, { threshold: 0, rootMargin: '120px 0px' });
      io.observe(testSection);
      window.addEventListener('scroll', syncTestimonialsVisibility, { passive: true });
      window.addEventListener('hashchange', () => setTimeout(syncTestimonialsVisibility, 400), { passive: true });
      setTimeout(syncTestimonialsVisibility, 450);
    } else {
      isVisible = true;
      startDrift();
    }

    function nudgeTrack(direction, isAuto = false) {
      if (!testTrack) return;
      if (!isAuto) {
        isInteracting = true;
        if (interactionTimeout) clearTimeout(interactionTimeout);
        interactionTimeout = setTimeout(() => { isInteracting = false; }, 1200);
      }

      const step = isMobileTrack() ? (testTrack.clientWidth + 16) : 470;
      const half = testTrack.scrollWidth / 2;
      if (direction === 'left') {
        if (testTrack.scrollLeft <= 20) {
          testTrack.scrollLeft += half;
        }
        testTrack.scrollBy({ left: -step, behavior: 'smooth' });
      } else {
        if (testTrack.scrollLeft >= half - 10) {
          testTrack.scrollLeft -= half;
        }
        testTrack.scrollBy({ left: step, behavior: 'smooth' });
      }
    }

    if (btnPrev) btnPrev.addEventListener('click', () => nudgeTrack('left'));
    if (btnNext) btnNext.addEventListener('click', () => nudgeTrack('right'));

    // Keyboard Arrow Keys support
    window.addEventListener('keydown', (e) => {
      const activeTag = document.activeElement ? document.activeElement.tagName : '';
      if (['INPUT', 'TEXTAREA'].includes(activeTag)) return;
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        nudgeTrack('left');
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        nudgeTrack('right');
      }
    });
  }

  // =========================================================================
  // 8. STAT COUNTER ANIMATION WITH CUBIC EASING & SCROLL FALLBACK
  // =========================================================================
  const statNumbers = document.querySelectorAll('.stat-counter-number');
  let checkStatCountersVisible = () => { };
  if (statNumbers.length > 0) {
    const animateStatEl = (el) => {
      if (el.getAttribute('data-counted') === 'true') return;
      el.setAttribute('data-counted', 'true');
      const target = parseInt(el.getAttribute('data-target') || '0', 10);
      if (shouldReduceMotion()) {
        el.textContent = target;
        return;
      }
      const duration = 1200;
      const stepTime = 1000 / 60;
      const totalSteps = duration / stepTime;
      let step = 0;

      const counter = setInterval(() => {
        step++;
        const progress = step / totalSteps;
        const current = Math.round(target * (1 - Math.pow(1 - progress, 3)));
        el.textContent = current;
        if (step >= totalSteps) {
          clearInterval(counter);
          el.textContent = target;
        }
      }, stepTime);
    };

    let allStatsCounted = false;
    checkStatCountersVisible = () => {
      if (allStatsCounted) return;
      const vh = window.innerHeight || document.documentElement.clientHeight;
      let remaining = 0;
      statNumbers.forEach((num) => {
        if (num.getAttribute('data-counted') === 'true') return;
        const rect = num.getBoundingClientRect();
        if (rect.top < vh + 80) {
          animateStatEl(num);
        } else {
          remaining++;
        }
      });
      if (remaining === 0) {
        allStatsCounted = true;
      }
    };

    if ('IntersectionObserver' in window) {
      const statObserver = new IntersectionObserver((entries, obs) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            animateStatEl(entry.target);
            obs.unobserve(entry.target);
          }
        });
      }, { threshold: 0, rootMargin: '80px 0px' });

      statNumbers.forEach((num) => {
        const rect = num.getBoundingClientRect();
        if (rect.top < window.innerHeight + 80) {
          animateStatEl(num);
        } else {
          statObserver.observe(num);
        }
      });
    } else {
      statNumbers.forEach(animateStatEl);
    }

    // Safety fallback so stat counters never remain at 0 after fast scroll or reduced-motion toggle
    setTimeout(() => {
      checkStatCountersVisible();
    }, 1800);
  }

  // =========================================================================
  // 9. TECHNOLOGIES FILTER TABS WITH DIAGONAL TRACK SWITCHING & ANIMATION SYNC
  // =========================================================================
  const techTabs = document.querySelectorAll('.tech-filter-btn');
  const techGroups = document.querySelectorAll('.tech-category-group');
  const activeTitle = document.getElementById('active-category-title');
  const activeBadge = document.getElementById('active-category-badge');

  const categoryMeta = {
    'All': {
      badge: 'Multi-Discipline Engineering',
      title: 'All Technology Disciplines'
    },
    'Frontend': {
      badge: 'Client-Side Engineering',
      title: 'Frontend Languages & UI Frameworks (HTML, CSS, JS)'
    },
    'Backend': {
      badge: 'Server Architecture',
      title: 'Backend Frameworks & Server APIs (eg: Python, Laravel, PHP, Node.js)'
    },
    'Database': {
      badge: 'Data Layer & Caching',
      title: 'Database & Storage Systems (eg: MySQL, MongoDB, PostgreSQL, Redis)'
    },
    'Mobile': {
      badge: 'Native & Multiplatform',
      title: 'Mobile App Development (eg: Flutter, Swift, React Native, iOS)'
    },
    'Cloud': {
      badge: 'Infrastructure & DevOps',
      title: 'Cloud & DevOps Engineering (eg: AWS, Azure, Google Cloud, Docker)'
    }
  };

  techTabs.forEach((btn) => {
    btn.addEventListener('click', () => {
      const cat = btn.getAttribute('data-category');
      techTabs.forEach((b) => {
        b.classList.remove('glass-btn-primary', 'shadow-sm', 'text-white');
        b.classList.add('glass-btn-secondary', 'text-[#475569]');
      });
      btn.classList.add('glass-btn-primary', 'shadow-sm', 'text-white');
      btn.classList.remove('glass-btn-secondary', 'text-[#475569]');

      if (categoryMeta[cat]) {
        if (activeTitle) activeTitle.textContent = categoryMeta[cat].title;
        if (activeBadge) activeBadge.textContent = categoryMeta[cat].badge;
      }

      techGroups.forEach((group) => {
        const match = group.getAttribute('data-category') === cat;
        const tracks = group.querySelectorAll('.tech-row-track');
        if (match) {
          group.style.display = 'block';
          group.style.opacity = '0';
          group.style.transform = 'translateY(10px)';
          group.style.transition = 'all 0.35s ease';
          tracks.forEach((track) => {
            track.style.animationPlayState = 'running';
          });
          setTimeout(() => {
            group.style.opacity = '1';
            group.style.transform = 'translateY(0)';
          }, 30);
        } else {
          group.style.display = 'none';
        }
      });

      if (typeof syncTrackBounds === 'function') {
        syncTrackBounds();
      }
      if (typeof updateStackingCards === 'function') {
        updateStackingCards(true);
      }
      if (typeof refreshSectionOffsets === 'function') {
        refreshSectionOffsets();
      }
      if (lenis) lenis.resize();
    });
  });

  // =========================================================================
  // 10. STICKY STACKING CARDS SCROLL ENGINE (PINNED STAGE + JAVASCRIPT SCROLL)
  // =========================================================================
  const pinTrack = document.getElementById('projects-pin-track');
  const pinStage = document.getElementById('projects-pin-stage');
  const deckContainer = document.querySelector('.stacking-deck-container');
  const projectCards = document.querySelectorAll('.stacking-card-item');
  const projectTabs = document.querySelectorAll('.project-filter-btn');
  let lastStackProgress = -1;
  let visibleStackItems = [];
  let cachedTrackTop = 0;
  let cachedTrackMaxScroll = 0;
  let cachedTravelDistance = 620;
  let cachedIntroEnd = 0.06;
  let cachedAnimEnd = 0.89;

  function syncTrackBounds() {
    if (!pinTrack) return;
    cachedTrackTop = pinTrack.getBoundingClientRect().top + (window.scrollY || window.pageYOffset || 0);
    const stageHeight = (pinStage && pinStage.offsetHeight) || window.innerHeight;
    cachedTrackMaxScroll = Math.max(0, pinTrack.offsetHeight - stageHeight);
    cachedTravelDistance = Math.max(stageHeight * 0.95, 620);
  }

  function updateTrackHeight() {
    if (!pinTrack) return;
    visibleStackItems = Array.from(projectCards)
      .filter((card) => card.style.display !== 'none')
      .map((card, idx) => {
        card.style.setProperty('--stack-idx', idx);
        return {
          card,
          headerTab: card.querySelector('.stacking-card-header'),
          lastBg: '',
        };
      });
    const count = visibleStackItems.length;
    const supportsSvh = typeof CSS !== 'undefined' && typeof CSS.supports === 'function' && CSS.supports('height', '100svh');
    if (count <= 1) {
      pinTrack.style.height = supportsSvh ? '100svh' : '100vh';
      cachedIntroEnd = 0;
      cachedAnimEnd = 1;
    } else {
      // Generous sequential runway so every card arrives one-by-one before unpinning to next section
      const isCompactViewport = window.innerWidth < 768;
      const scrollPerCard = isCompactViewport ? 280 : 240;
      const introPad = 100;
      const outroHold = 180;
      const totalScrollTravel = introPad + (count - 1) * scrollPerCard + outroHold;
      cachedIntroEnd = introPad / totalScrollTravel;
      cachedAnimEnd = (totalScrollTravel - outroHold) / totalScrollTravel;
      pinTrack.style.height = supportsSvh
        ? `calc(100svh + ${totalScrollTravel}px)`
        : `${window.innerHeight + totalScrollTravel}px`;
    }
    if (deckContainer) {
      deckContainer.style.transform = 'translate3d(0, 0, 0)';
      deckContainer.style.opacity = '1';
    }
    syncTrackBounds();
    if (lenis) lenis.resize();
  }

  function updateStackingCards(forceUpdate = false, scrollPos) {
    if (!pinTrack || !pinStage || !visibleStackItems.length) return;

    const totalCards = visibleStackItems.length;
    if (totalCards === 1) {
      const onlyCard = visibleStackItems[0].card;
      onlyCard.style.transform = 'translate3d(0, 0, 0) scale(1) rotate(0deg)';
      onlyCard.style.opacity = '1';
      onlyCard.style.visibility = 'visible';
      onlyCard.style.pointerEvents = 'auto';
      return;
    }

    if (cachedTrackMaxScroll <= 0) {
      syncTrackBounds();
      if (cachedTrackMaxScroll <= 0) return;
    }

    // Progress goes strictly from 0 to 1 while pinned in the viewport (zero layout reads per scroll tick)
    const y = typeof scrollPos === 'number' ? scrollPos : (window.scrollY || window.pageYOffset || 0);
    const trackTop = cachedTrackTop - y;
    const progress = Math.min(Math.max(-trackTop / cachedTrackMaxScroll, 0), 1);
    if (!forceUpdate && Math.abs(progress - lastStackProgress) < 0.0005) {
      return;
    }
    lastStackProgress = progress;
    const totalSteps = totalCards - 1;

    // Timeline partitions computed from pixel pads so all cards arrive one-by-one before outro unpins
    const introEnd = cachedIntroEnd;
    const animEnd = cachedAnimEnd;
    const animSpan = Math.max(0.01, animEnd - introEnd);
    const stepSpan = animSpan / totalSteps;
    const travelDistance = cachedTravelDistance;

    for (let index = 0; index < totalCards; index++) {
      const item = visibleStackItems[index];
      const card = item.card;
      const headerTab = item.headerTab;

      if (index === 0) {
        // Foundation card: stays in place, dims & scales as cards stack over it
        let coveredDepth = 0;
        if (progress > introEnd) {
          coveredDepth = Math.min((progress - introEnd) / stepSpan, totalSteps);
        }

        const scale = Math.max(1 - coveredDepth * 0.024, 0.89);
        const tabR = Math.round(Math.max(255 - coveredDepth * 10, 226));
        const tabG = Math.round(Math.max(255 - coveredDepth * 9, 232));
        const tabB = Math.round(Math.max(255 - coveredDepth * 7, 240));
        const nextBg = `rgb(${tabR}, ${tabG}, ${tabB})`;

        card.style.transform = `translate3d(0, 0, 0) scale(${scale.toFixed(4)}) rotate(0deg)`;
        if (forceUpdate || card.dataset.cardState !== 'base') {
          card.dataset.cardState = 'base';
          card.style.opacity = '1';
          card.style.visibility = 'visible';
          card.style.pointerEvents = 'auto';
        }
        if (headerTab && item.lastBg !== nextBg) {
          item.lastBg = nextBg;
          headerTab.style.backgroundColor = nextBg;
        }
        continue;
      }

      // Subsequent cards (index >= 1)
      const stepStart = introEnd + (index - 1) * stepSpan;
      const stepEnd = introEnd + index * stepSpan;
      const initialTilt = (index % 2 === 1) ? -2.2 : 2.2;

      if (progress <= stepStart) {
        // Card is waiting below the stage (skip redundant writes if already waiting)
        if (card.dataset.cardState !== 'waiting' || forceUpdate) {
          card.dataset.cardState = 'waiting';
          card.style.transform = `translate3d(0, ${travelDistance}px, 0) scale(1) rotate(${initialTilt}deg)`;
          card.style.opacity = '0';
          card.style.visibility = 'hidden';
          card.style.pointerEvents = 'none';
          if (headerTab && item.lastBg !== 'rgb(255, 255, 255)') {
            item.lastBg = 'rgb(255, 255, 255)';
            headerTab.style.backgroundColor = 'rgb(255, 255, 255)';
          }
        }
      } else if (progress >= stepEnd) {
        // Card is fully docked; calculate depth from cards docked on top of it
        const cardsAbove = (progress - stepEnd) / stepSpan;
        const coveredDepth = Math.max(0, Math.min(cardsAbove, totalSteps - index));

        const scale = Math.max(1 - coveredDepth * 0.024, 0.89);
        const tabR = Math.round(Math.max(255 - coveredDepth * 10, 226));
        const tabG = Math.round(Math.max(255 - coveredDepth * 9, 232));
        const tabB = Math.round(Math.max(255 - coveredDepth * 7, 240));
        const nextBg = `rgb(${tabR}, ${tabG}, ${tabB})`;

        card.style.transform = `translate3d(0, 0, 0) scale(${scale.toFixed(4)}) rotate(0deg)`;
        if (card.dataset.cardState !== 'docked' || forceUpdate) {
          card.dataset.cardState = 'docked';
          card.style.opacity = '1';
          card.style.visibility = 'visible';
          card.style.pointerEvents = 'auto';
        }
        if (headerTab && item.lastBg !== nextBg) {
          item.lastBg = nextBg;
          headerTab.style.backgroundColor = nextBg;
        }
      } else {
        // Card is actively traveling and docking in line-by-line order
        const prevState = card.dataset.cardState;
        const t = (progress - stepStart) / (stepEnd - stepStart);
        // Smooth cubic ease-out
        const ease = 1 - Math.pow(1 - t, 2.5);

        const currentY = (1 - ease) * travelDistance;
        const currentTilt = (1 - ease) * initialTilt;
        // Fade in quickly during first 25% of travel, then fully opaque as it moves
        const currentOpacity = Math.min(t * 4.0, 1);

        card.style.transform = `translate3d(0, ${currentY.toFixed(1)}px, 0) scale(1) rotate(${currentTilt.toFixed(2)}deg)`;
        card.style.opacity = currentOpacity.toFixed(3);
        if (prevState !== 'moving' || forceUpdate) {
          card.dataset.cardState = 'moving';
          card.style.visibility = 'visible';
          card.style.pointerEvents = 'auto';
        }
        if (headerTab && item.lastBg !== 'rgb(255, 255, 255)') {
          item.lastBg = 'rgb(255, 255, 255)';
          headerTab.style.backgroundColor = 'rgb(255, 255, 255)';
        }
      }
    }
  }

  if (pinTrack) {
    updateTrackHeight();
    let lastTrackWidth = window.innerWidth;
    window.addEventListener('resize', () => {
      if (window.innerWidth !== lastTrackWidth) {
        lastTrackWidth = window.innerWidth;
        updateTrackHeight();
        updateStackingCards(true);
      }
    }, { passive: true });
    window.addEventListener('orientationchange', () => {
      setTimeout(() => {
        lastTrackWidth = window.innerWidth;
        updateTrackHeight();
        updateStackingCards(true);
      }, 150);
    }, { passive: true });
    window.addEventListener('load', () => {
      syncTrackBounds();
      updateStackingCards(true);
      document.querySelectorAll('.stacking-card-item img').forEach((img) => {
        if (typeof img.decode === 'function') img.decode().catch(() => { });
      });
    }, { passive: true });
    if ('ResizeObserver' in window) {
      const mainEl = document.querySelector('main');
      if (mainEl) {
        let lastObservedH = mainEl.offsetHeight;
        new ResizeObserver(() => {
          if (Math.abs(mainEl.offsetHeight - lastObservedH) > 4) {
            lastObservedH = mainEl.offsetHeight;
            syncTrackBounds();
            updateStackingCards(true);
            if (typeof refreshSectionOffsets === 'function') {
              refreshSectionOffsets();
            }
          }
        }).observe(mainEl);
      }
    }
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => {
        syncTrackBounds();
        updateStackingCards(true);
      });
    }
    updateStackingCards(true);
  }

  // Filter Buttons Handler
  projectTabs.forEach((btn) => {
    btn.addEventListener('click', () => {
      const cat = btn.getAttribute('data-category');
      projectTabs.forEach((b) => {
        b.classList.remove('glass-btn-primary', 'shadow-sm', 'text-white');
        b.classList.add('glass-btn-secondary', 'text-[#475569]');
      });
      btn.classList.add('glass-btn-primary', 'shadow-sm', 'text-white');
      btn.classList.remove('glass-btn-secondary', 'text-[#475569]');

      let visibleCount = 0;
      projectCards.forEach((card) => {
        const match = (cat === 'all' || card.getAttribute('data-category') === cat);
        if (match) {
          card.style.display = '';
          card.style.setProperty('--stack-idx', visibleCount);
          visibleCount++;
        } else {
          card.style.display = 'none';
        }
      });

      // Recalculate track height and stacking immediately
      updateTrackHeight();
      updateStackingCards(true);
      if (typeof refreshSectionOffsets === 'function') {
        refreshSectionOffsets();
      }
    });
  });

  // Modal Setup
  const modal = document.getElementById('project-modal');
  const modalClose = document.getElementById('modal-close');
  const modalTriggers = document.querySelectorAll('.open-project-modal');

  if (modal) {
    const modalContent = modal.querySelector('.modal-dialog-box') || modal.firstElementChild;

    modalTriggers.forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        const title = btn.getAttribute('data-title') || '';
        const client = btn.getAttribute('data-client') || '';
        const summary = btn.getAttribute('data-summary') || '';
        const category = btn.getAttribute('data-category') || '';
        const metricVal = btn.getAttribute('data-metric-val') || '';
        const metricLabel = btn.getAttribute('data-metric-label') || '';

        const mTitle = document.getElementById('modal-title');
        const mClient = document.getElementById('modal-client');
        const mSummary = document.getElementById('modal-summary');
        const mCategory = document.getElementById('modal-category');
        const mMetricVal = document.getElementById('modal-metric-val');
        const mMetricLabel = document.getElementById('modal-metric-label');

        if (mTitle) mTitle.textContent = title;
        if (mClient) mClient.textContent = 'Client: ' + client;
        if (mSummary) mSummary.textContent = summary;
        if (mCategory) mCategory.textContent = category;
        if (mMetricVal) mMetricVal.textContent = metricVal;
        if (mMetricLabel) mMetricLabel.textContent = metricLabel;

        modal.classList.remove('hidden');
        modal.classList.add('modal-animate-backdrop');
        if (modalContent) modalContent.classList.add('modal-animate-content');
        document.body.style.overflow = 'hidden';
        if (lenis) lenis.stop();
      });
    });

    const closeModal = () => {
      modal.classList.add('hidden');
      modal.classList.remove('modal-animate-backdrop');
      if (modalContent) modalContent.classList.remove('modal-animate-content');
      document.body.style.overflow = '';
      if (lenis) lenis.start();
    };

    if (modalClose) modalClose.addEventListener('click', closeModal);

    const modalDiscussBtn = document.getElementById('modal-discuss-btn');
    if (modalDiscussBtn) {
      modalDiscussBtn.addEventListener('click', () => {
        closeModal();
      });
    }

    modal.addEventListener('click', (e) => {
      if (e.target === modal) closeModal();
    });

    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !modal.classList.contains('hidden')) {
        closeModal();
      }
    });
  }

  // =========================================================================
  // 11. MAGNETIC BUTTONS (POINTER-AWARE, RAF-THROTTLED WITH CACHED RECT)
  // =========================================================================
  const magneticButtons = document.querySelectorAll('.glass-btn-primary, .glass-btn-secondary');
  runSafe(() => {
    magneticButtons.forEach((btn) => {
      let btnRect = null;
      let btnRaf = false;
      let lastX = 0;
      let lastY = 0;

      btn.addEventListener('pointerenter', (e) => {
        if (e.pointerType === 'touch' || isLastPointerTouch() || shouldReduceMotion()) return;
        btnRect = btn.getBoundingClientRect();
        btn.style.transition = 'none';
      }, { passive: true });

      btn.addEventListener('pointermove', (e) => {
        if (e.pointerType === 'touch' || isLastPointerTouch() || shouldReduceMotion()) return;
        lastX = e.clientX;
        lastY = e.clientY;
        if (btnRaf) return;
        btnRaf = true;
        requestAnimationFrame(() => {
          btnRaf = false;
          if (isLastPointerTouch() || shouldReduceMotion()) return;
          const rect = btnRect || btn.getBoundingClientRect();
          btnRect = rect;
          const x = lastX - rect.left - rect.width / 2;
          const y = lastY - rect.top - rect.height / 2;
          btn.style.transform = `translate3d(${(x * 0.15).toFixed(1)}px, ${(y * 0.15).toFixed(1)}px, 0)`;
        });
      }, { passive: true });

      const resetMagnet = () => {
        btnRect = null;
        btn.style.transform = '';
        btn.style.transition = 'transform 0.3s cubic-bezier(0.16, 1, 0.3, 1)';
      };
      btn.addEventListener('pointerleave', resetMagnet, { passive: true });
      btn.addEventListener('pointercancel', resetMagnet, { passive: true });
    });
  });

  // =========================================================================
  // 12. SHARED FORM VALIDATION, 10-DIGIT MASKING & REAL SMTP SUBMISSION
  // =========================================================================
  const validateNameValue = (raw) => {
    const cleaned = String(raw || '').replace(/\s+/g, ' ').trim();
    if (cleaned.length < 2 || cleaned.length > 80 || !/^[A-Za-z][A-Za-z\s.'-]{1,79}$/.test(cleaned)) {
      return 'Please enter a valid full name using letters only (2-80 chars).';
    }
    return '';
  };

  const validateEmailValue = (raw) => {
    const email = String(raw || '').trim();
    if (!email || email.length > 120 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      return 'Please enter a valid email address (e.g. name@company.com).';
    }
    return '';
  };

  const validateTenDigitPhoneValue = (raw) => {
    const digits = String(raw || '').replace(/\D+/g, '');
    if (!/^[0-9]{10}$/.test(digits) || digits === '0000000000') {
      return 'Please enter a valid 10-digit mobile number.';
    }
    return '';
  };

  const getFieldValue = (form, selector) => {
    const el = form.querySelector(selector);
    return el ? el.value : '';
  };

  const wireValidatedAjaxForm = ({
    form,
    endpoint,
    loadingText,
    bannerEl,
    bannerTextEl,
    validateFn,
    onSuccess,
  }) => {
    if (!form) return;

    const showBanner = (msg) => {
      if (bannerTextEl) bannerTextEl.textContent = msg;
      if (bannerEl) bannerEl.classList.remove('hidden');
    };

    const hideBanner = () => {
      if (bannerEl) bannerEl.classList.add('hidden');
      if (bannerTextEl) bannerTextEl.textContent = '';
    };

    const setFieldError = (fieldName, msg) => {
      const errEl = form.querySelector(`[data-field-error="${fieldName}"]`);
      const inputEl = form.querySelector(`[name="${fieldName}"]`);
      if (errEl) {
        errEl.textContent = msg || '';
        errEl.classList.toggle('hidden', !msg);
      }
      if (inputEl) {
        inputEl.classList.toggle('is-invalid', Boolean(msg));
      }
    };

    const clearAllFieldErrors = () => {
      form.querySelectorAll('[data-field-error]').forEach((el) => {
        el.textContent = '';
        el.classList.add('hidden');
      });
      form.querySelectorAll('input, select, textarea').forEach((el) => {
        el.classList.remove('is-invalid');
      });
    };

    // Enforce numeric-only 10 digits on type/paste (handles +91 or leading 0 pastes cleanly)
    const phoneInput = form.querySelector('input[name="phone"]');
    if (phoneInput) {
      const normalizePhoneValue = (raw) => {
        let digitsOnly = String(raw || '').replace(/\D+/g, '');
        if (digitsOnly.length === 12 && digitsOnly.startsWith('91')) {
          digitsOnly = digitsOnly.slice(2);
        } else if (digitsOnly.length === 11 && digitsOnly.startsWith('0')) {
          digitsOnly = digitsOnly.slice(1);
        }
        return digitsOnly.slice(0, 10);
      };
      phoneInput.addEventListener('paste', (ev) => {
        const text = ev.clipboardData ? ev.clipboardData.getData('text') : '';
        if (text) {
          ev.preventDefault();
          phoneInput.value = normalizePhoneValue(text);
          phoneInput.dispatchEvent(new Event('input', { bubbles: true }));
        }
      });
      phoneInput.addEventListener('input', () => {
        const clean = normalizePhoneValue(phoneInput.value);
        if (phoneInput.value !== clean) {
          phoneInput.value = clean;
        }
      });
    }

    // Clear inline field error immediately when user edits field
    form.querySelectorAll('input, select, textarea').forEach((el) => {
      const clearField = () => {
        const name = el.getAttribute('name');
        if (name) setFieldError(name, '');
        hideBanner();
      };
      el.addEventListener('input', clearField);
      el.addEventListener('change', clearField);
    });

    form.addEventListener('submit', async (e) => {
      if (form.getAttribute('data-ajax') === 'false') return;
      e.preventDefault();
      hideBanner();
      clearAllFieldErrors();

      const clientErrors = validateFn(form);
      const errKeys = Object.keys(clientErrors);
      if (errKeys.length > 0) {
        errKeys.forEach((k) => setFieldError(k, clientErrors[k]));
        const firstEl = form.querySelector(`[name="${errKeys[0]}"]`);
        if (firstEl) firstEl.focus();
        return;
      }

      const submitBtn = form.querySelector('button[type="submit"]');
      const originalHtml = submitBtn ? submitBtn.innerHTML : '';
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerHTML = `<span>${loadingText}</span>`;
      }

      try {
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'X-Requested-With': 'XMLHttpRequest' },
          body: new FormData(form),
        });
        const rawText = await res.text();
        let data = null;
        try {
          data = JSON.parse(rawText);
        } catch (_) {
          showBanner('Unexpected server response. Please try again.');
          return;
        }

        if (data && data.ok) {
          if (data.mode === 'web3forms_client' && data.endpoint && data.payload) {
            const wfRes = await fetch(data.endpoint, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                'Accept': 'application/json',
              },
              body: JSON.stringify(data.payload),
            });
            const wfText = await wfRes.text();
            let wfData = null;
            try {
              wfData = JSON.parse(wfText);
            } catch (_) {
              wfData = null;
            }
            if (!wfData || !(wfData.success === true || wfData.success === 'true')) {
              const fallbackMsg = wfRes.status === 403
                ? 'Email relay rejected the automated/headless request (HTTP 403). Test in a normal browser tab, or add a Gmail App Password in includes/mail-config.local.php.'
                : `Unable to deliver email via Web3Forms (HTTP ${wfRes.status}).`;
              showBanner((wfData && wfData.message) ? wfData.message : fallbackMsg);
              return;
            }
          }
          form.reset();
          onSuccess();
          if (typeof lucide !== 'undefined') lucide.createIcons();
        } else {
          if (data && data.errors && Object.keys(data.errors).length > 0) {
            Object.entries(data.errors).forEach(([k, msg]) => setFieldError(k, msg));
          } else {
            showBanner((data && data.message) ? data.message : 'Unable to submit right now.');
          }
        }
      } catch (err) {
        showBanner('Network error while sending submission. Please try again.');
      } finally {
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.innerHTML = originalHtml;
          if (typeof lucide !== 'undefined') lucide.createIcons();
        }
      }
    });
  };

  // Contact Inquiry Form (index.php)
  const contactForm = document.getElementById('contact-form');
  const contactSuccess = document.getElementById('contact-success');
  const contactResetBtn = document.getElementById('contact-reset-btn');
  if (contactForm && contactSuccess) {
    wireValidatedAjaxForm({
      form: contactForm,
      endpoint: 'index.php',
      loadingText: 'Sending Inquiry...',
      bannerEl: document.getElementById('contact-error-banner'),
      bannerTextEl: document.getElementById('contact-error-text'),
      validateFn: (form) => {
        const errs = {};
        const nameErr = validateNameValue(getFieldValue(form, '[name="name"]'));
        const emailErr = validateEmailValue(getFieldValue(form, '[name="email"]'));
        const phoneErr = validateTenDigitPhoneValue(getFieldValue(form, '[name="phone"]'));
        const msg = String(getFieldValue(form, '[name="message"]') || '').trim();
        if (nameErr) errs.name = nameErr;
        if (emailErr) errs.email = emailErr;
        if (phoneErr) errs.phone = phoneErr;
        if (msg.length < 15 || msg.length > 2000) {
          errs.message = 'Project description must be between 15 and 2000 characters.';
        }
        return errs;
      },
      onSuccess: () => {
        contactForm.classList.add('hidden');
        contactSuccess.classList.remove('hidden');
      },
    });

    if (contactResetBtn) {
      contactResetBtn.addEventListener('click', () => {
        const errBanner = document.getElementById('contact-error-banner');
        if (errBanner) errBanner.classList.add('hidden');
        contactSuccess.classList.add('hidden');
        contactForm.classList.remove('hidden');
      });
    }
  }

  // Careers Resume Form (careers.php)
  const resumeForm = document.getElementById('careers-resume-form');
  const resumeSuccessModal = document.getElementById('resume-success-modal');
  if (resumeForm) {
    wireValidatedAjaxForm({
      form: resumeForm,
      endpoint: 'careers.php',
      loadingText: 'Submitting...',
      bannerEl: document.getElementById('career-error-banner'),
      bannerTextEl: document.getElementById('career-error-text'),
      validateFn: (form) => {
        const errs = {};
        const pos = String(getFieldValue(form, '[name="position"]') || '').trim();
        const cover = String(getFieldValue(form, '[name="cover_letter"]') || '').trim();
        const nameErr = validateNameValue(getFieldValue(form, '[name="name"]'));
        const emailErr = validateEmailValue(getFieldValue(form, '[name="email"]'));
        const phoneErr = validateTenDigitPhoneValue(getFieldValue(form, '[name="phone"]'));
        const fileInput = form.querySelector('[name="resume"]');
        const file = fileInput && fileInput.files ? fileInput.files[0] : null;

        if (!pos) errs.position = 'Please select an opening position.';
        if (cover.length > 3000) errs.cover_letter = 'Cover letter must be 3000 characters or fewer.';
        if (nameErr) errs.name = nameErr;
        if (emailErr) errs.email = emailErr;
        if (phoneErr) errs.phone = phoneErr;
        if (!file) {
          errs.resume = 'Please attach your resume (PDF, DOC, or DOCX up to 10MB).';
        } else {
          const ext = file.name.split('.').pop().toLowerCase();
          if (!['pdf', 'doc', 'docx'].includes(ext)) {
            errs.resume = 'Resume must be a PDF, DOC, or DOCX file.';
          } else if (file.size <= 0 || file.size > 10 * 1024 * 1024) {
            errs.resume = 'Resume file size must be between 1 byte and 10MB.';
          }
        }
        return errs;
      },
      onSuccess: () => {
        if (resumeSuccessModal) {
          resumeSuccessModal.classList.remove('opacity-0', 'pointer-events-none', 'invisible');
          const dialog = resumeSuccessModal.querySelector('.relative');
          if (dialog) {
            dialog.classList.remove('scale-95');
            dialog.classList.add('scale-100');
          }
          resumeSuccessModal.setAttribute('aria-hidden', 'false');
          document.body.style.overflow = 'hidden';
          if (lenis) lenis.stop();
        }
      },
    });
  }

  // =========================================================================
  // 13. SINGLE PAGE SCROLLSPY & UNIVERSAL ANCHOR NAVIGATION
  // =========================================================================
  const navTrackSections = [
    { id: 'home', navIndex: 0 },
    { id: 'about', navIndex: 1 },
    { id: 'why-us', navIndex: 1 },
    { id: 'services', navIndex: 2 },
    { id: 'technologies', navIndex: 3 },
    { id: 'projects', navIndex: 4 },
    { id: 'testimonials', navIndex: 4 },
    { id: 'contact', navIndex: -1 },
  ];

  let currentActiveNavIndex = -1;
  const gooeyEl = document.getElementById('shree-gooey-nav');
  const mobileNavLinks = document.querySelectorAll('#mobile-menu a.mobile-nav-link');

  const setMobileActiveLink = (activeLink) => {
    if (!mobileNavLinks || !mobileNavLinks.length) return;
    mobileNavLinks.forEach((link) => {
      if (link === activeLink) {
        link.setAttribute('data-mobile-active', 'true');
      } else {
        link.removeAttribute('data-mobile-active');
      }
    });
  };

  const setMobileActiveByHref = (targetHref) => {
    if (!mobileNavLinks || !mobileNavLinks.length || !targetHref) return;
    let matched = null;
    mobileNavLinks.forEach((link) => {
      if (link.getAttribute('href') === targetHref) {
        matched = link;
      }
    });
    if (matched) {
      setMobileActiveLink(matched);
    }
  };

  if (mobileMenu && mobileNavLinks.length) {
    mobileNavLinks.forEach((link) => {
      link.addEventListener('click', () => {
        setMobileActiveLink(link);
        if (typeof link.blur === 'function') {
          link.blur();
        }
      });
    });
  }

  const updateActiveNav = (newIndex) => {
    if (newIndex === currentActiveNavIndex) return;
    currentActiveNavIndex = newIndex;

    // Sync GooeyNav liquid pill on desktop (>= 1024px) only; mobile menu active state updates strictly on click
    if (window.innerWidth >= 1024 && gooeyEl && gooeyEl.__gooeyNavInstance && typeof gooeyEl.__gooeyNavInstance.select === 'function') {
      if (newIndex >= 0) {
        gooeyEl.__gooeyNavInstance.select(newIndex);
      } else {
        gooeyEl.querySelectorAll('.gooey-nav__item').forEach((it) => {
          it.removeAttribute('data-active');
          const lnk = it.querySelector('.gooey-nav__link');
          if (lnk) lnk.removeAttribute('aria-current');
        });
      }
    }
  };

  let cachedSections = [];
  let cachedDocHeight = 0;
  let cachedWinHeight = window.innerHeight;
  let refreshSectionOffsets = () => {
    cachedDocHeight = document.documentElement.scrollHeight;
    cachedWinHeight = window.innerHeight;
    cachedSections = [];
    for (let i = 0; i < navTrackSections.length; i++) {
      const item = navTrackSections[i];
      const secEl = document.getElementById(item.id);
      if (secEl) {
        cachedSections.push({
          id: item.id,
          navIndex: item.navIndex,
          top: secEl.offsetTop,
        });
      }
    }
  };

  let navClickLockUntil = 0;
  const evaluateScrollSpy = (scrollPos) => {
    if (performance.now() < navClickLockUntil) return;
    const y = typeof scrollPos === 'number' ? scrollPos : window.scrollY;
    if (!cachedDocHeight || cachedSections.length === 0) {
      refreshSectionOffsets();
    }

    // If user reaches near bottom of the page, unselect dock nav
    const scrollBottom = y + cachedWinHeight;
    if (scrollBottom >= cachedDocHeight - 80) {
      updateActiveNav(-1, 'contact');
      return;
    }

    const scrollTriggerPos = y + 180;
    let activeIndex = 0;
    let activeId = 'home';

    for (let i = cachedSections.length - 1; i >= 0; i--) {
      const item = cachedSections[i];
      if (scrollTriggerPos >= item.top) {
        activeIndex = item.navIndex;
        activeId = item.id;
        break;
      }
    }

    updateActiveNav(activeIndex, activeId);
  };

  // Only enable scrollspy on pages with single-page section anchors (like index.php)
  const isSinglePageApp = !!document.getElementById('services');
  if (isSinglePageApp) {
    refreshSectionOffsets();
    window.addEventListener('resize', refreshSectionOffsets, { passive: true });
    window.addEventListener('load', refreshSectionOffsets, { passive: true });
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(refreshSectionOffsets);
    }
    setTimeout(() => {
      refreshSectionOffsets();
      if (!window.location.hash) {
        evaluateScrollSpy();
      }
    }, 200);
  }

  // Smooth scroll handler for all internal anchor links (Directory cards, mobile links, buttons, footer)
  let mobileScrollTimer = null;
  document.querySelectorAll('a[href^="#"]').forEach((anchor) => {
    // Avoid double-handling gooey-nav links
    if (anchor.closest('.gooey-nav')) return;

    anchor.addEventListener('click', (e) => {
      const hash = anchor.getAttribute('href');
      if (!hash || hash === '#') {
        e.preventDefault();
        return;
      }
      if (hash.startsWith('#!')) return;

      const target = document.querySelector(hash);
      if (target) {
        e.preventDefault();
        if (mobileScrollTimer) {
          clearTimeout(mobileScrollTimer);
          mobileScrollTimer = null;
        }

        const isMobileAnchor = !!anchor.closest('#mobile-menu');
        if (isMobileAnchor && anchor.classList.contains('mobile-nav-link')) {
          setMobileActiveLink(anchor);
          if (typeof anchor.blur === 'function') {
            anchor.blur();
          }
        }

        // Identify corresponding nav index and lock briefly during smooth scroll
        const found = navTrackSections.find((item) => '#' + item.id === hash);
        if (found) {
          navClickLockUntil = performance.now() + 1400;
          updateActiveNav(found.navIndex, found.id);
        }

        const runScrollToTarget = () => {
          setMobileMenuOpen(false);
          const navOffset = 80;
          const targetTop = target.getBoundingClientRect().top + window.pageYOffset - navOffset;
          if (lenis && shouldUseLenis() && !shouldReduceMotion()) {
            lenis.scrollTo(target, { offset: -navOffset, duration: 1.0 });
          } else {
            smoothScrollToY(targetTop);
          }

          if (history.pushState) {
            history.pushState(null, '', hash);
          }
        };

        if (isMobileAnchor) {
          mobileScrollTimer = setTimeout(() => {
            mobileScrollTimer = null;
            runScrollToTarget();
          }, 160);
        } else {
          runScrollToTarget();
        }
      }
    });
  });

  // Handle direct navigation with hash on page load
  if (window.location.hash) {
    setMobileActiveByHref(window.location.hash);
    setTimeout(() => {
      const initialTarget = document.querySelector(window.location.hash);
      if (initialTarget) {
        const found = navTrackSections.find((item) => '#' + item.id === window.location.hash);
        if (found) {
          navClickLockUntil = performance.now() + 1400;
          updateActiveNav(found.navIndex, found.id);
        }
        const navOffset = 80;
        const targetTop = initialTarget.getBoundingClientRect().top + window.pageYOffset - navOffset;
        if (lenis && shouldUseLenis() && !shouldReduceMotion()) {
          lenis.scrollTo(initialTarget, { offset: -navOffset, duration: 1.0 });
        } else {
          smoothScrollToY(targetTop);
        }
      }
    }, 300);
  }

  // Close mobile menu and unlock scroll cleanly on bfcache restore
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) {
      setMobileMenuOpen(false);
      document.body.style.overflow = '';
      if (lenis) lenis.start();
    }
  });

  // Pause off-screen continuous CSS animations (hero orbit & tech marquee) to keep scrolling 60FPS
  // Using data attributes instead of inline animationPlayState preserves CSS :hover pause rules!
  const heroSectionEl = document.getElementById('home');
  const techSectionEl = document.getElementById('technologies');
  const syncShowcaseVisibility = () => {
    const vh = window.innerHeight || document.documentElement.clientHeight || 800;
    const paused = shouldPauseShowcase();
    if (heroSectionEl) {
      const r = heroSectionEl.getBoundingClientRect();
      const visible = r.width > 0 && r.top < vh + 250 && r.bottom > -250;
      isHeroInView = visible;
      if (visible && !paused) {
        heroSectionEl.removeAttribute('data-orbit-offscreen');
      } else {
        heroSectionEl.setAttribute('data-orbit-offscreen', 'true');
      }
    }
    if (techSectionEl) {
      const r = techSectionEl.getBoundingClientRect();
      const visible = r.width > 0 && r.top < vh + 250 && r.bottom > -250;
      if (visible && !paused) {
        techSectionEl.removeAttribute('data-tech-offscreen');
      } else {
        techSectionEl.setAttribute('data-tech-offscreen', 'true');
      }
    }
  };

  if ('IntersectionObserver' in window) {
    if (heroSectionEl) {
      const heroObs = new IntersectionObserver((entries) => {
        const latest = entries[entries.length - 1];
        isHeroInView = latest.isIntersecting;
        if (isHeroInView && !shouldPauseShowcase()) {
          heroSectionEl.removeAttribute('data-orbit-offscreen');
        } else {
          heroSectionEl.setAttribute('data-orbit-offscreen', 'true');
        }
      }, { threshold: 0, rootMargin: '250px 0px' });
      heroObs.observe(heroSectionEl);
    }

    if (techSectionEl) {
      const techObs = new IntersectionObserver((entries) => {
        const latest = entries[entries.length - 1];
        if (latest.isIntersecting && !shouldPauseShowcase()) {
          techSectionEl.removeAttribute('data-tech-offscreen');
        } else {
          techSectionEl.setAttribute('data-tech-offscreen', 'true');
        }
      }, { threshold: 0, rootMargin: '250px 0px' });
      techObs.observe(techSectionEl);
    }
  }
  syncShowcaseVisibility();
  window.addEventListener('hashchange', () => setTimeout(syncShowcaseVisibility, 400), { passive: true });
  setTimeout(syncShowcaseVisibility, 450);

  // Unified Scroll Sync across Lenis Smooth Wheel AND Native Scrollbar/Keyboard/Touchpad Scrolls
  let lastSyncedY = -1;
  let lastFooterShadowY = Math.max(0, window.scrollY || window.pageYOffset || 0);
  let footerScrollUpTimer = null;
  let footerShadowVisible = false;
  const siteFooterEl = document.querySelector('.site-footer');
  const setFooterScrollUpShadow = (show) => {
    if (!siteFooterEl || footerShadowVisible === show) return;
    footerShadowVisible = show;
    siteFooterEl.classList.toggle('footer-scroll-up-shadow', show);
  };

  let nativeScrollRaf = null;
  const syncAllOnScroll = (yPos) => {
    const y = typeof yPos === 'number' ? yPos : (window.scrollY || window.pageYOffset || 0);
    if (Math.abs(y - lastSyncedY) < 0.25) return;
    lastSyncedY = y;

    if (siteFooterEl) {
      const footerDelta = y - lastFooterShadowY;
      lastFooterShadowY = y;
      if (window.innerWidth < 768 && footerDelta < -0.5) {
        setFooterScrollUpShadow(true);
        if (footerScrollUpTimer) clearTimeout(footerScrollUpTimer);
        footerScrollUpTimer = setTimeout(() => {
          footerScrollUpTimer = null;
          setFooterScrollUpShadow(false);
        }, 180);
      } else if (footerDelta > 0.5 || window.innerWidth >= 768) {
        if (footerScrollUpTimer) {
          clearTimeout(footerScrollUpTimer);
          footerScrollUpTimer = null;
        }
        setFooterScrollUpShadow(false);
      }
    }

    updateHeaderScroll(y);
    checkStatCountersVisible();
    if (pinTrack) {
      updateStackingCards(false, y);
    }
    if (isSinglePageApp && window.innerWidth >= 1024) {
      evaluateScrollSpy(y);
    }
  };

  if (lenis) {
    lenis.on('scroll', (e) => {
      const y = e && typeof e.scroll === 'number' ? e.scroll : window.scrollY;
      syncAllOnScroll(y);
    });
  }

  window.addEventListener('scroll', () => {
    if (nativeScrollRaf) return;
    nativeScrollRaf = requestAnimationFrame(() => {
      nativeScrollRaf = null;
      const y = (lenis && shouldUseLenis() && lenis.isScrolling === 'smooth') ? lenis.scroll : (window.scrollY || window.pageYOffset || 0);
      syncAllOnScroll(y);
    });
  }, { passive: true });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initShreeTech);
} else {
  initShreeTech();
}
