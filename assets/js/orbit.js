/**
 * Shree Tech - Continuous Curved 3D Orbit Carousel Engine
 * High-Performance GPU-Composited Orbital Scrolling with Non-Overlapping Mobile Arc
 */
(function () {
  'use strict';

  // Symmetrical orbit slot angles in degrees (clockwise)
  // Slot 0: Center Active Focus (front bottom, 90 deg)
  // Slots 1-7: Satellites passing cleanly along reduced orbit line
  const SLOT_ANGLES = [90, 34, -8, -50, -90, -130, -172, -214];

  function shouldPauseShowcase() {
    if (typeof window.__shreeShouldPauseShowcase === 'function') {
      return window.__shreeShouldPauseShowcase();
    }
    return document.documentElement.getAttribute('data-motion-override') === 'off';
  }

  function easeOutQuart(x) {
    return 1 - Math.pow(1 - x, 4);
  }

  function easeInOutCubic(x) {
    return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  }

  class OrbitServicesEngine {
    constructor(root, options = {}) {
      this.root = root;
      this.options = Object.assign(
        {
          autoRotate: true,
          // Balanced smooth continuous rotation speed (~0.22 slots/sec = ~4.5s per card)
          speed: 0.22,
          onActiveChange: null
        },
        options
      );

      this.items = Array.from(this.root.querySelectorAll('[data-orbit-item]'));
      this.itemMeta = this.items.map((el, i) => ({
        el,
        full: el.querySelector('.card-full-view'),
        interactive: null,
        isActive: i === 0,
        lastTransform: '',
        lastZIndex: '',
        lastOpacity: ''
      }));
      this.count = this.items.length;
      this.activeIndex = 0;

      // Measured card dimensions (updated in build)
      this.cardW = 410;
      this.cardH = 380;

      // Continuous rotation float (0.0 = card 0 active, 1.0 = card 1 active, etc.)
      this.currentRot = 0;
      this.targetRot = 0;
      this.isAnimating = false;
      this.rafId = null;
      this.continuousRafId = null;
      this.lastTickTime = null;

      // Interaction & visibility flags
      this.isInView = true;
      this.isDragging = false;
      this.activePointerId = null;
      this.pointerCaptured = false;
      this.dragStartX = 0;
      this.dragStartY = 0;
      this.dragLock = null;
      this.rotAtDragStart = 0;
      this.hasMoved = false;
      this.suppressClickUntil = 0;
      this.rankScratch = this.items.map((_, i) => ({ i, score: 0 }));

      this.init();
    }

    init() {
      if (!this.root || !this.count) return;

      this.build();
      this.render(this.currentRot);
      this.bindEvents();
      this.syncInViewFromRect();
      this.startAutoRotate();

      if (typeof lucide !== 'undefined' && !this.root.querySelector('svg.lucide')) {
        lucide.createIcons();
      }
    }

    syncInViewFromRect() {
      if (!this.root) return;
      const rect = this.root.getBoundingClientRect();
      const vh = window.innerHeight || document.documentElement.clientHeight || 800;
      const inView = rect.width > 0 && rect.height > 0 && rect.top < vh + 160 && rect.bottom > -160;
      if (inView) {
        this.isInView = true;
        if (!document.hidden) {
          this.startAutoRotate();
        }
      }
    }

    updateMovingState() {
      const moving = this.isDragging || this.isAnimating;
      if (moving) {
        if (this.root.getAttribute('data-orbit-moving') !== 'true') {
          this.root.setAttribute('data-orbit-moving', 'true');
        }
      } else if (this.root.hasAttribute('data-orbit-moving')) {
        this.root.removeAttribute('data-orbit-moving');
      }
    }

    build() {
      this.width = this.root.clientWidth || 1200;
      this.height = this.root.clientHeight || 620;
      const vw = window.innerWidth || document.documentElement.clientWidth || this.width;
      this.isMobile = vw <= 640 || this.width < 640;
      this.isTablet = !this.isMobile && this.width < 1150;

      const firstItem = this.items[0];
      if (firstItem) {
        this.cardW = firstItem.offsetWidth || (this.isMobile ? 336 : this.isTablet ? 392 : 410);
        this.cardH = firstItem.offsetHeight || (this.isMobile ? 390 : this.isTablet ? 416 : 380);
      }

      if (this.isMobile) {
        // Upper orbital arch + tight horizontal separation during transitions (no wide center gap)
        this.rx = Math.min(220, Math.round(this.width * 0.43));
        this.ry = Math.min(142, Math.round(this.height * 0.25));
        this.cx = this.width / 2;
        this.cy = Math.round(this.height * 0.34);
      } else if (this.isTablet) {
        this.rx = Math.min(340, Math.round(this.width * 0.34));
        this.ry = Math.min(130, Math.round(this.height * 0.215));
        this.cx = this.width / 2;
        this.cy = Math.round(this.height * 0.41);
      } else {
        this.rx = Math.min(390, Math.round(this.width * 0.32));
        this.ry = Math.min(142, Math.round(this.height * 0.23));
        this.cx = this.width / 2;
        this.cy = Math.round(this.height * 0.38);
      }

      // Update SVG path for exact visual orbit guide line
      const pathEl = this.root.querySelector('[data-orbit-path]');
      if (pathEl) {
        const d = `M ${this.cx - this.rx} ${this.cy} A ${this.rx} ${this.ry} 0 1 0 ${this.cx + this.rx} ${this.cy} A ${this.rx} ${this.ry} 0 1 0 ${this.cx - this.rx} ${this.cy}`;
        pathEl.setAttribute('d', d);
      }

      const svgEl = this.root.querySelector('[data-orbit-svg]');
      if (svgEl) {
        svgEl.setAttribute('viewBox', `0 0 ${this.width} ${this.height}`);
      }
    }

    /**
     * Smooth 60fps rendering of all cards along the elliptical orbit
     */
    render(rot) {
      const count = this.count;
      let nearestIdx = 0;
      let minDist = Infinity;

      for (let i = 0; i < count; i++) {
        const it = this.items[i];
        const relPos = ((i - rot) % count + count) % count;
        const baseIdx = Math.floor(relPos);
        const frac = relPos - baseIdx;

        // Smooth angle interpolation along the 8 orbit slots
        const a1 = SLOT_ANGLES[baseIdx % count];
        const a2 = SLOT_ANGLES[(baseIdx + 1) % count];
        let diff = a2 - a1;
        while (diff > 180) diff -= 360;
        while (diff < -180) diff += 360;
        const angleDeg = a1 + diff * frac;
        const angleRad = (angleDeg * Math.PI) / 180;

        // Distance from center active slot (relPos == 0)
        const distFromCenter = Math.min(relPos, count - relPos);
        if (distFromCenter < minDist) {
          minDist = distFromCenter;
          nearestIdx = i;
        }
        const isCenter = distFromCenter < 0.45;

        const depth = Math.sin(angleRad); // -1 (back top) to +1 (front bottom)
        const depthNorm = (depth + 1) / 2; // 0 (back) to 1 (front)

        let px;
        const py = this.cy + this.ry * Math.sin(angleRad);
        let smoothFocus;
        let scale;

        if (this.isMobile) {
          // Smooth tight mobile orbital curve (keeps leaving/entering cards beside each other with ~22-32px gutter and zero overlap)
          const focusRaw = Math.max(0, 1 - distFromCenter / 0.85);
          smoothFocus = focusRaw * focusRaw * (3 - 2 * focusRaw);
          const satScale = 0.25 + 0.05 * depthNorm;
          scale = satScale + (1.0 - satScale) * smoothFocus;

          const isLeftHalf = relPos > count / 2;
          const transSine = distFromCenter < 1 ? Math.sin(distFromCenter * Math.PI) : 0;
          const swipePush = (isLeftHalf ? -1 : 1) * transSine * (this.cardW * 0.09);
          px = this.cx + this.rx * Math.cos(angleRad) + swipePush;
        } else {
          const focusRaw = Math.max(0, 1 - distFromCenter / 1.1);
          smoothFocus = focusRaw * focusRaw * (3 - 2 * focusRaw);
          const minSat = 0.40;
          const satRange = 0.09;
          const satScale = minSat + satRange * depthNorm;
          scale = satScale + (1.0 - satScale) * smoothFocus;
          px = this.cx + this.rx * Math.cos(angleRad);
        }

        // Solid opaque surface across cards eliminates translucent double-text ghosting & opacity-step flicker
        const nextOp = '1';

        // Rank score for discrete z-index ordering (written only when card order swaps)
        this.rankScratch[i].i = i;
        this.rankScratch[i].score = depthNorm * 40 + smoothFocus * 120;

        // Subpixel GPU transform centered on (px, py) for jitter-free 60/90/120Hz motion
        const tx = (px - this.cardW / 2).toFixed(2);
        const ty = (py - this.cardH / 2).toFixed(2);
        const nextTransform = `translate3d(${tx}px, ${ty}px, 0) scale(${scale.toFixed(4)})`;

        const meta = this.itemMeta[i];
        if (meta) {
          if (meta.lastTransform !== nextTransform) {
            meta.lastTransform = nextTransform;
            it.style.transform = nextTransform;
          }
          if (meta.lastOpacity !== nextOp) {
            meta.lastOpacity = nextOp;
            it.style.opacity = nextOp;
          }

          const fullInteractive = smoothFocus >= 0.45;
          if (meta.interactive !== fullInteractive) {
            meta.interactive = fullInteractive;
            if (meta.full) meta.full.style.pointerEvents = fullInteractive ? 'auto' : 'none';
          }
          if (isCenter !== meta.isActive) {
            meta.isActive = isCenter;
            if (isCenter) it.setAttribute('data-active', 'true');
            else it.removeAttribute('data-active');
          }
        } else {
          it.style.transform = nextTransform;
          it.style.opacity = nextOp;
          if (isCenter) it.setAttribute('data-active', 'true');
          else it.removeAttribute('data-active');
        }
      }

      // Quantize stacking order into discrete ranks (10..17) so zIndex mutates only on order swaps
      this.rankScratch.sort((a, b) => a.score - b.score);
      for (let rank = 0; rank < count; rank++) {
        const idx = this.rankScratch[rank].i;
        const nextZ = String(10 + rank);
        const meta = this.itemMeta[idx];
        if (meta) {
          if (meta.lastZIndex !== nextZ) {
            meta.lastZIndex = nextZ;
            this.items[idx].style.zIndex = nextZ;
          }
        } else {
          this.items[idx].style.zIndex = nextZ;
        }
      }

      if (nearestIdx !== this.activeIndex) {
        this.activeIndex = nearestIdx;
        if (typeof this.options.onActiveChange === 'function') {
          this.options.onActiveChange(this.activeIndex);
        }
      }
    }

    /**
     * Smoothly animates carousel rotation from currentRot to targetRot over duration (ms)
     */
    animateTo(targetRot, duration = 950, easeFn = easeInOutCubic) {
      if (this.rafId) {
        cancelAnimationFrame(this.rafId);
        this.rafId = null;
      }

      if (shouldPauseShowcase() || duration <= 0) {
        this.isAnimating = false;
        this.updateMovingState();
        this.currentRot = targetRot;
        this.render(this.currentRot);
        this.lastTickTime = performance.now();
        return;
      }

      this.isAnimating = true;
      this.updateMovingState();
      const startRot = this.currentRot;
      const startTime = performance.now();

      const tick = now => {
        const elapsed = now - startTime;
        const progress = Math.min(1, elapsed / duration);
        const ease = easeFn(progress);

        this.currentRot = startRot + (targetRot - startRot) * ease;
        this.render(this.currentRot);

        if (progress < 1) {
          this.rafId = requestAnimationFrame(tick);
        } else {
          this.currentRot = targetRot;
          this.render(this.currentRot);
          this.isAnimating = false;
          this.updateMovingState();
          this.rafId = null;
          this.lastTickTime = performance.now();
        }
      };

      this.rafId = requestAnimationFrame(tick);
    }

    setActive(index) {
      const currentNorm = ((this.currentRot % this.count) + this.count) % this.count;
      let diff = index - currentNorm;
      if (diff > this.count / 2) diff -= this.count;
      if (diff < -this.count / 2) diff += this.count;

      this.targetRot = this.currentRot + diff;
      this.animateTo(this.targetRot, 780, easeInOutCubic);
    }

    next() {
      this.targetRot = Math.round(this.currentRot) + 1;
      this.animateTo(this.targetRot, 750, easeInOutCubic);
    }

    prev() {
      this.targetRot = Math.round(this.currentRot) - 1;
      this.animateTo(this.targetRot, 750, easeInOutCubic);
    }

    startAutoRotate() {
      if (!this.options.autoRotate) return;
      if (shouldPauseShowcase()) return;
      if (this.continuousRafId || !this.isInView || document.hidden) return;

      this.lastTickTime = performance.now();
      this.smoothDt = 0.016;

      const loop = now => {
        if (!this.isInView || document.hidden || shouldPauseShowcase()) {
          this.continuousRafId = null;
          return;
        }
        this.continuousRafId = requestAnimationFrame(loop);

        const rawDt = Math.min(0.033, Math.max(0, (now - (this.lastTickTime || now)) / 1000));
        this.lastTickTime = now;
        this.smoothDt += (rawDt - this.smoothDt) * 0.25;

        if (!this.isDragging && !this.isAnimating) {
          this.currentRot += this.smoothDt * this.options.speed;
          if (this.currentRot >= this.count * 1000) {
            this.currentRot -= this.count * 1000;
          }
          this.render(this.currentRot);
        }
      };

      this.continuousRafId = requestAnimationFrame(loop);
    }

    stopAutoRotate() {
      if (this.continuousRafId) {
        cancelAnimationFrame(this.continuousRafId);
        this.continuousRafId = null;
      }
    }

    bindEvents() {
      // 1. Next / Previous Buttons across all cards
      this.root.querySelectorAll('.orbit-next-btn').forEach(btn => {
        btn.addEventListener('click', e => {
          e.preventDefault();
          e.stopPropagation();
          this.next();
        });
      });

      this.root.querySelectorAll('.orbit-prev-btn').forEach(btn => {
        btn.addEventListener('click', e => {
          e.preventDefault();
          e.stopPropagation();
          this.prev();
        });
      });

      // 2. Unified Pointer Events with deferred setPointerCapture (>6px) so child clicks still fire
      const onPointerDown = e => {
        if (e.pointerType === 'mouse' && e.button !== 0) return;
        if (e.target.closest('a') || e.target.closest('button')) return;
        if (this.activePointerId !== null) return;

        // Cancel any running snap tween immediately on any pointer down (including touch)
        if (this.rafId) {
          cancelAnimationFrame(this.rafId);
          this.rafId = null;
          this.isAnimating = false;
        }

        const isTouchLike = e.pointerType === 'touch' || e.pointerType === 'pen';
        this.activePointerId = e.pointerId;
        this.pointerCaptured = false;
        this.isDragging = true;
        this.hasMoved = false;
        this.dragStartX = e.clientX;
        this.dragStartY = e.clientY;
        this.dragLock = isTouchLike ? null : 'horizontal';
        this.rotAtDragStart = this.currentRot;
        this.updateMovingState();
      };

      const onPointerMove = e => {
        if (!this.isDragging || e.pointerId !== this.activePointerId) return;

        const diffX = e.clientX - this.dragStartX;
        const diffY = e.clientY - this.dragStartY;

        if (this.dragLock === null) {
          if (Math.abs(diffY) > 5 && Math.abs(diffY) >= Math.abs(diffX) * 0.75) {
            this.dragLock = 'vertical';
            this.isDragging = false;
            this.activePointerId = null;
            this.updateMovingState();
            return;
          }
          if (Math.abs(diffX) > 12 && Math.abs(diffX) > Math.abs(diffY) * 1.4) {
            this.dragLock = 'horizontal';
          } else {
            return;
          }
        }

        if (this.dragLock !== 'horizontal') return;

        if (Math.abs(diffX) > 6) {
          this.hasMoved = true;
          this.root.setAttribute('data-dragging', 'true');
          if (!this.pointerCaptured && typeof this.root.setPointerCapture === 'function') {
            try {
              this.root.setPointerCapture(e.pointerId);
              this.pointerCaptured = true;
            } catch (_) {}
          }
        }

        const sensitivity = this.isMobile ? 180 : 260;
        const deltaRot = -diffX / sensitivity;
        this.currentRot = this.rotAtDragStart + deltaRot;
        if (!this.dragRafId) {
          this.dragRafId = requestAnimationFrame(() => {
            this.dragRafId = null;
            this.render(this.currentRot);
          });
        }
      };

      const finishPointerDrag = e => {
        if (this.dragRafId) {
          cancelAnimationFrame(this.dragRafId);
          this.dragRafId = null;
        }
        if (e && e.pointerId !== undefined && e.pointerId !== this.activePointerId) return;
        if (this.pointerCaptured && this.activePointerId !== null && typeof this.root.releasePointerCapture === 'function') {
          try {
            this.root.releasePointerCapture(this.activePointerId);
          } catch (_) {}
        }
        this.activePointerId = null;
        this.pointerCaptured = false;

        if (!this.isDragging) {
          this.root.removeAttribute('data-dragging');
          this.updateMovingState();
          return;
        }

        const wasHorizontal = this.dragLock === 'horizontal';
        const moved = this.hasMoved;
        this.isDragging = false;
        this.dragLock = null;
        this.root.removeAttribute('data-dragging');
        this.updateMovingState();

        if (wasHorizontal && moved) {
          this.suppressClickUntil = performance.now() + 280;
          const nearestSlot = Math.round(this.currentRot);
          this.targetRot = nearestSlot;
          this.animateTo(nearestSlot, 520, easeOutQuart);
        } else {
          this.lastTickTime = performance.now();
        }

        setTimeout(() => {
          this.hasMoved = false;
        }, 60);
      };

      this.root.addEventListener('pointerdown', onPointerDown);
      this.root.addEventListener('pointermove', onPointerMove);
      this.root.addEventListener('pointerup', finishPointerDrag);
      this.root.addEventListener('pointercancel', finishPointerDrag);
      window.addEventListener('blur', () => finishPointerDrag(null));

      // 3. Click any inactive satellite card to bring it to center focus
      this.items.forEach((item, idx) => {
        item.addEventListener('click', e => {
          if (this.hasMoved || performance.now() < this.suppressClickUntil) return;
          if (idx === this.activeIndex) return;
          if (e.target.closest('a') || e.target.closest('button')) return;
          e.preventDefault();
          this.setActive(idx);
        });
      });

      // 4. Pause RAF when scrolled off-screen or tab hidden (+ hash/scroll fallback for mobile)
      if ('IntersectionObserver' in window) {
        const viewObserver = new IntersectionObserver(
          entries => {
            const latest = entries[entries.length - 1];
            this.isInView = latest.isIntersecting;
            if (this.isInView && !document.hidden) {
              this.lastTickTime = performance.now();
              this.startAutoRotate();
            } else {
              this.stopAutoRotate();
            }
          },
          { threshold: 0, rootMargin: '150px 0px' }
        );
        viewObserver.observe(this.root);
      }

      window.addEventListener('hashchange', () => {
        setTimeout(() => this.syncInViewFromRect(), 380);
      }, { passive: true });
      window.addEventListener('load', () => {
        this.build();
        this.render(this.currentRot);
        this.syncInViewFromRect();
      }, { passive: true });
      setTimeout(() => this.syncInViewFromRect(), 450);

      document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
          this.stopAutoRotate();
        } else {
          this.syncInViewFromRect();
          if (this.isInView) {
            this.lastTickTime = performance.now();
            this.startAutoRotate();
          }
        }
      });

      // 5. Responsive layout handling via ResizeObserver (with window resize fallback)
      let resizeTimer = null;
      const onResize = () => {
        clearTimeout(resizeTimer);
        resizeTimer = setTimeout(() => {
          this.build();
          this.render(this.currentRot);
        }, 100);
      };

      if ('ResizeObserver' in window) {
        let lastObservedW = this.width;
        let lastObservedH = this.height;
        const ro = new ResizeObserver(entries => {
          const entry = entries[0];
          const nextW = entry && entry.contentRect ? Math.round(entry.contentRect.width) : this.root.clientWidth;
          const nextH = entry && entry.contentRect ? Math.round(entry.contentRect.height) : this.root.clientHeight;
          if ((nextW && nextW !== lastObservedW) || (nextH && nextH !== lastObservedH)) {
            lastObservedW = nextW;
            lastObservedH = nextH;
            onResize();
          }
        });
        ro.observe(this.root);
      } else {
        window.addEventListener('resize', onResize, { passive: true });
      }
    }
  }

  function init() {
    const container = document.getElementById('services-orbit-container');
    if (!container) return;

    const engine = new OrbitServicesEngine(container, {
      autoRotate: true,
      speed: 0.22
    });

    window.__shreeTechOrbit = engine;
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
