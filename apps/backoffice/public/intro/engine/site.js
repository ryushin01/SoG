/* SecureVision(secvision.online, MK Vision Studio)의 화면 코드를 허락받아 가져와 SoG의 자료와 글에 맞게 고쳤습니다. 불러오는 화면·스크롤·메뉴의 움직임입니다. */
(function () {
  const f = (t, n = document) => n.querySelector(t),
    g = (t, n = document) => [...n.querySelectorAll(t)],
    F = matchMedia('(prefers-reduced-motion: reduce)').matches,
    pt = (t) => {
      if (!t || t[0] !== '#' || t.length < 2) return null;
      try {
        return document.querySelector(t);
      } catch {
        return null;
      }
    },
    J = (t, n, e) => Math.min(e, Math.max(n, t)),
    K = (t, n = 0) => {
      const e = Math.sin(t * 127.1 + n * 311.7) * 43758.5453;
      return e - Math.floor(e);
    },
    W = (t, n, e) => ((e = Math.max(0, Math.min(1, (e - t) / (n - t)))), e * e * (3 - 2 * e)),
    gt = (t, n) => {
      const e = Math.floor(t),
        o = Math.floor(n),
        s = W(0, 1, t - e),
        i = W(0, 1, n - o);
      return (
        (K(e, o) * (1 - s) + K(e + 1, o) * s) * (1 - i) +
        (K(e, o + 1) * (1 - s) + K(e + 1, o + 1) * s) * i
      );
    },
    yt = (t, n) => gt(t, n) * 0.62 + gt(t * 2.1, n * 2.1) * 0.27 + gt(t * 4.3, n * 4.3) * 0.11,
    wt = [
      [8, 132, 150],
      [14, 150, 190],
      [18, 116, 186],
      [22, 82, 158],
    ];
  function Mt(t, n, e) {
    const o = t.canvas.width,
      s = t.canvas.height,
      i =
        t.beeld && t.beeld.width === o && t.beeld.height === s
          ? t.beeld
          : (t.beeld = t.createImageData(o, s)),
      a = i.data;
    for (let l = 0, r = 0; l < s; l++)
      for (let c = 0; c < o; c++, r += 4) {
        const h = (c + 0.5) / o,
          d = (l + 0.5) / s,
          E = Math.max(
            0,
            Math.min(
              2.999,
              (W(0.26, 0.74, yt(c * 0.07 + 40 - n * 0.03, l * 0.08 - n * 0.05)) * 0.7 +
                d * 0.42 -
                h * 0.12) *
                3,
            ),
          ),
          S = E | 0,
          m = E - S,
          M = wt[S],
          w = wt[S + 1];
        ((a[r] = M[0] + (w[0] - M[0]) * m),
          (a[r + 1] = M[1] + (w[1] - M[1]) * m),
          (a[r + 2] = M[2] + (w[2] - M[2]) * m),
          (a[r + 3] =
            255 *
            e(h, d) *
            (0.3 + 0.6 * W(0.28, 0.72, yt(c * 0.1 - n * 0.07, l * 0.11 + n * 0.04))) *
            (0.9 + 0.2 * K(c, l))));
      }
    t.putImageData(i, 0, 0);
  }
  const X = f('.boot');
  if (X && document.documentElement.classList.contains('noboot'))
    (X.remove(), document.body.classList.add('ready'));
  else if (X) {
    document.documentElement.classList.add('booting');
    const t = f('.boot-bar', X),
      n = f('.boot-log', X),
      e = f('.boot-count span', X);
    t.innerHTML = '<i></i>'.repeat(40);
    const o = g('i', t);
    o.forEach((M, w) => {
      const C = w / 39;
      M.style.setProperty('--k', `rgb(${91 - 55 * C},${228 - 72 * C},${255 - 12 * C})`);
    });
    const s = document.createElement('canvas'),
      i = s.getContext('2d');
    ((s.className = 'boot-verloop'),
      (s.width = Math.ceil(innerWidth / 28)),
      (s.height = Math.ceil(innerHeight / 28)),
      X.prepend(s));
    let a = 0;
    const l = [
      [8, '창고', '서울 본 창고 여는 중'],
      [22, '재고', '품목 120개<u> · 로케이션 132칸</u>'],
      [38, '피킹', '작업자 6명 준비'],
      [54, '출고', '출고 지시 12건 확인'],
      [68, '통관', '서류 맞춤<u> · 예시</u>'],
      [82, '배송', '항공 · 해상 · 육상<u> · 예시</u>'],
      [96, '화면', '화면 펼치는 중'],
    ];
    let r = 12,
      c = 0,
      h = 0,
      d = performance.now(),
      E = !1;
    const S = F ? 1 : 2300;
    (addEventListener('DOMContentLoaded', () => {
      r = Math.max(r, 45);
    }),
      document.readyState !== 'loading' && (r = 45),
      (document.fonts ? document.fonts.ready : Promise.resolve()).then(() => {
        r = Math.max(r, 78);
      }),
      addEventListener('load', () => {
        r = 100;
      }),
      setTimeout(() => {
        r = 100;
      }, 4200));
    const m = (M) => {
      const w = Math.max(0, M - d),
        C = Math.min(r, 100 * Math.min(1, w / S) + (r < 100, 0));
      for (
        c += (Math.min(C, r) - c) * (F ? 1 : 0.085),
          Math.min(C, r) - c < 0.4 && (c = Math.min(C, r)),
          e.textContent = String(Math.floor(c)).padStart(3, '0'),
          o.forEach((T, y) => T.classList.toggle('on', (y / o.length) * 100 < c));
        h < l.length && c >= l[h][0];
      ) {
        const [, T, y] = l[h++];
        n.insertAdjacentHTML(
          'beforeend',
          `<div><i>${(w / 1e3).toFixed(2).padStart(5, '0')}</i><b>${T}</b><span>${y}</span><s></s><em>ok</em></div>`,
        );
      }
      if ((X.style.setProperty('--p', c / 100), M - a > 80)) {
        a = M;
        const T = 0.35 + (0.65 * c) / 100;
        Mt(
          i,
          M / 1e3,
          (y, p) =>
            T *
            Math.min(
              1,
              W(0.95, 0.1, Math.hypot(y * 0.9, (1 - p) * 1.15)) * 1.05 +
                W(0.62, 0.05, Math.hypot((1 - y) * 0.9, p * 1.2)) * 0.55,
            ),
        );
      }
      if (c >= 99.5 && w >= S && !E) {
        ((E = !0),
          (e.textContent = '100'),
          setTimeout(
            () => {
              (X.classList.add('open'),
                document.documentElement.classList.remove('booting'),
                document.body.classList.add('ready'),
                setTimeout(() => X.classList.add('done'), 1100));
            },
            F ? 0 : 260,
          ));
        return;
      }
      requestAnimationFrame(m);
    };
    requestAnimationFrame(m);
  } else document.body.classList.add('ready');
  if (
    (addEventListener('load', () => {
      try {
        sessionStorage.setItem('sog-intro-boot', 1);
      } catch {}
    }),
    !('onpagereveal' in window) && !F)
  ) {
    const t = document.documentElement;
    (t.classList.add('pg-in'),
      document.addEventListener('click', (n) => {
        const e = n.target.closest?.('a[href]');
        if (
          !e ||
          n.defaultPrevented ||
          n.button ||
          n.metaKey ||
          n.ctrlKey ||
          n.shiftKey ||
          n.altKey ||
          e.target ||
          e.hasAttribute('download')
        )
          return;
        const o = new URL(e.href, location.href);
        o.origin !== location.origin ||
          (o.pathname === location.pathname && o.search === location.search) ||
          /\.(?!html)\w+$/.test(o.pathname) ||
          (n.preventDefault(),
          t.classList.add('pg-uit'),
          setTimeout(() => {
            location.href = o.href;
          }, 200));
      }),
      addEventListener('pageshow', (n) => {
        n.persisted && t.classList.remove('pg-uit');
      }));
  }
  if (
    (g('[data-split]').forEach((t) => {
      let n = 0;
      const e = (o) => {
        [...o.childNodes].forEach((s) => {
          if (s.nodeType === 3) {
            const i = document.createDocumentFragment();
            (s.textContent.split(/(\s+)/).forEach((a) => {
              if (!a) return;
              if (/^\s+$/.test(a)) {
                i.append(' ');
                return;
              }
              const l = document.createElement('span');
              ((l.className = 'w'),
                [...a].forEach((r) => {
                  const c = document.createElement('span');
                  ((c.className = 'ch'),
                    c.style.setProperty('--i', n++),
                    (c.textContent = r),
                    l.append(c));
                }),
                i.append(l));
            }),
              s.replaceWith(i));
          } else s.nodeType === 1 && s.tagName !== 'BR' && e(s);
        });
      };
      (t.setAttribute('aria-label', t.innerText.replace(/\s+/g, ' ').trim()),
        e(t),
        t.classList.add('split'));
    }),
    !F && matchMedia('(pointer:fine)').matches)
  ) {
    document.documentElement.classList.add('lenis');
    let t = scrollY,
      n = scrollY,
      e = !1,
      o = null,
      s = 0;
    const i = () => document.documentElement.scrollHeight - innerHeight,
      a = () => {
        (o && (t = J(o.getBoundingClientRect().top + scrollY - s, 0, i())),
          (n += (t - n) * 0.1),
          Math.abs(t - n) < 0.5 && ((n = t), (e = !1), (o = null)),
          window.scrollTo(0, n),
          e && requestAnimationFrame(a));
      },
      l = (r) => {
        ((t = J(r, 0, i())), e || ((e = !0), (n = scrollY), requestAnimationFrame(a)));
      };
    (addEventListener(
      'wheel',
      (r) => {
        r.ctrlKey ||
          r.target.closest('.toc,textarea,select,[data-native-scroll]') ||
          (r.preventDefault(),
          (o = null),
          l((e ? t : scrollY) + (r.deltaMode === 1 ? r.deltaY * 32 : r.deltaY)));
      },
      { passive: !1 },
    ),
      addEventListener(
        'scroll',
        () => {
          e || (t = n = scrollY);
        },
        { passive: !0 },
      ),
      document.addEventListener('click', (r) => {
        const c = r.target.closest("a[href*='#']");
        if (!c) return;
        const h = new URL(c.href, location.href);
        if (h.pathname !== location.pathname || !h.hash) return;
        const d = pt(h.hash);
        d &&
          (r.preventDefault(),
          history.pushState(null, '', h.hash),
          (s = d.matches('.gsec') ? 30 : 0),
          (o = d),
          l(d.getBoundingClientRect().top + scrollY - s));
      }),
      (window.SOG = Object.assign(window.SOG || {}, {
        scrollTo: (r) => {
          ((o = null), l(r));
        },
      })));
  }
  const vt = new IntersectionObserver(
    (t) =>
      t.forEach((n) => {
        n.isIntersecting && (n.target.classList.add('in'), vt.unobserve(n.target));
      }),
    { threshold: 0.18, rootMargin: '0px 0px -8% 0px' },
  );
  g('[data-reveal],.split,.window,.meet,[data-count],[data-roll],.flowline,.problem li').forEach(
    (t) => vt.observe(t),
  );
  const kt = '\u2593\u2592\u2591<>/\\[]{}=+*#%01';
  function xt(t, n, e = 700) {
    if (F) {
      t.textContent = n;
      return;
    }
    const o = performance.now(),
      s = (i) => {
        const a = J((i - o) / e, 0, 1),
          l = Math.floor(a * n.length);
        ((t.textContent =
          n.slice(0, l) +
          [...n.slice(l)]
            .map((r) => (r === ' ' ? ' ' : kt[(Math.random() * kt.length) | 0]))
            .join('')),
          a < 1 && requestAnimationFrame(s));
      };
    requestAnimationFrame(s);
  }
  window.SOG = Object.assign(window.SOG || {}, { scramble: xt });
  const St = new IntersectionObserver((t) =>
    t.forEach((n) => {
      n.isIntersecting &&
        (xt(n.target, n.target.dataset.scramble || n.target.textContent), St.unobserve(n.target));
    }),
  );
  g('[data-scramble]').forEach((t) => {
    ((t.dataset.scramble = t.dataset.scramble || t.textContent), St.observe(t));
  });
  const Ct = new IntersectionObserver(
    (t) =>
      t.forEach((n) => {
        if (!n.isIntersecting) return;
        Ct.unobserve(n.target);
        const e = n.target,
          o = parseFloat(e.dataset.count),
          s = +(e.dataset.dec || 0),
          i = e.dataset.pre || '',
          a = e.dataset.suf || '',
          l = performance.now(),
          r = F ? 1 : 1800,
          c = (d) =>
            i +
            d.toLocaleString('ko-KR', {
              minimumFractionDigits: s,
              maximumFractionDigits: s,
            }) +
            a,
          h = (d) => {
            const E = J((d - l) / r, 0, 1),
              S = o * (1 - Math.pow(1 - E, 4));
            ((e.textContent = c(S)), E < 1 && requestAnimationFrame(h));
          };
        requestAnimationFrame(h);
      }),
    { threshold: 0.5 },
  );
  (g('[data-count]').forEach((t) => {
    (F || (t.textContent = (t.dataset.pre || '') + '0' + (t.dataset.suf || '')), Ct.observe(t));
  }),
    g('[data-roll]').forEach((t) => {
      const n = t.dataset.roll;
      t.innerHTML = [...n]
        .map((o) => {
          if (!/\d/.test(o)) return `<span>${o}</span>`;
          const s = [];
          for (let i = 0; i < 20; i++) s.push((+o + 10 - ((19 - i) % 10)) % 10);
          return `<span class="roll"><span class="col">${s.map((i) => `<span>${i}</span>`).join('')}</span></span>`;
        })
        .join('');
      const e = () =>
        g('.col', t).forEach((o, s) => {
          ((o.style.transitionDelay = s * 140 + 'ms'), (o.style.transform = 'translateY(-95%)'));
        });
      new IntersectionObserver(
        (o, s) => {
          o[0].isIntersecting && (e(), s.disconnect());
        },
        { threshold: 0.6 },
      ).observe(t);
    }));
  const B = document.createElement('button');
  ((B.className = 'totop'),
    B.setAttribute('aria-label', '맨 위로'),
    (B.innerHTML =
      '<svg class="rand" viewBox="0 0 52 52" aria-hidden="true"><path pathLength="100" d="M26 1.5H36A14.500 14.500 0 0 1 50.500 16V36A14.500 14.500 0 0 1 36 50.500H16A14.500 14.500 0 0 1 1.500 36V16A14.500 14.500 0 0 1 16 1.500Z"/></svg><span class="plus"><svg viewBox="0 0 24 24" width="18" height="18"><path d="M12 19V5M6 11l6-6 6 6" stroke="currentColor" stroke-width="2" fill="none"/></svg></span>'),
    document.body.append(B),
    B.addEventListener('click', () => {
      window.SOG && SOG.scrollTo ? SOG.scrollTo(0) : scrollTo({ top: 0, behavior: 'smooth' });
    }));
  const Tt = () => {
    const t = scrollY / Math.max(1, document.documentElement.scrollHeight - innerHeight);
    (B.classList.toggle('on', scrollY > innerHeight * (innerWidth > 860 ? 0.2 : 0.8)),
      B.style.setProperty('--p', Math.min(100, t * 100).toFixed(1)));
  };
  (addEventListener('scroll', Tt, { passive: !0 }), Tt());
  const _ = f('.gids');
  if (_) {
    document.body.insertBefore(_, B);
    const t = g('a', _)
      .map((r, c) => [r, c ? pt(r.getAttribute('href')) : document.body])
      .filter((r) => r[1]);
    let n = 0,
      e = scrollY,
      o = !1;
    const s = () => _.classList.remove('op', 'vol'),
      i = (r) => {
        (clearTimeout(n), (n = setTimeout(s, r)));
      },
      a = () => {
        (clearTimeout(n), B.classList.contains('on') && _.classList.add('op', 'vol'));
      },
      l = () => {
        o = !1;
        const r = scrollY + innerHeight * 0.4;
        let c = 0;
        (t.forEach(([, h], d) => {
          d && h.getBoundingClientRect().top + scrollY <= r && (c = d);
        }),
          t.forEach(([h], d) => {
            (h.classList.toggle('on', d === c),
              h.classList.toggle('seen', d < c),
              d === c ? h.setAttribute('aria-current', 'true') : h.removeAttribute('aria-current'));
          }),
          !B.classList.contains('on') || (!c && !_.classList.contains('vol'))
            ? (clearTimeout(n), s())
            : Math.abs(scrollY - e) > 1 &&
              (_.classList.add('op'), _.classList.contains('vol') || i(1600)),
          (e = scrollY));
      };
    (addEventListener(
      'scroll',
      () => {
        o || ((o = !0), requestAnimationFrame(l));
      },
      { passive: !0 },
    ),
      l(),
      [_, B].forEach((r) => {
        (r.addEventListener('pointerenter', (c) => {
          c.pointerType === 'mouse' && a();
        }),
          r.addEventListener('pointerleave', () => i(400)),
          r.addEventListener('focusin', (c) => {
            c.target.matches(':focus-visible') && a();
          }),
          r.addEventListener('focusout', () => i(400)));
      }),
      addEventListener('keydown', (r) => {
        r.key === 'Escape' && s();
      }));
  }
  F ||
    (B.addEventListener('pointermove', (t) => {
      const n = B.getBoundingClientRect();
      B.style.translate = `${(t.clientX - n.left - n.width / 2) * 0.15}px ${(t.clientY - n.top - n.height / 2) * 0.25}px`;
    }),
    B.addEventListener('pointerleave', () => {
      B.style.translate = '';
    }));
  {
    const t = f('.drawer'),
      n = f('.dock .menu'),
      e = () => {
        (t.classList.remove('sub'), g('.dw-sub', t).forEach((s) => s.classList.remove('on')));
      },
      o = (s) => {
        t &&
          (t.classList.toggle('open', s),
          document.documentElement.classList.toggle('menu-open', s),
          n?.setAttribute('aria-expanded', s),
          e(),
          s && (t.scrollTop = 0));
      };
    (n?.addEventListener('click', () => o(!t.classList.contains('open'))),
      t &&
        (t.addEventListener('click', (s) => {
          (s.target.closest('a') || s.target === t || s.target.classList.contains('dw-main')) &&
            o(!1);
        }),
        g('.dw-go', t).forEach((s) =>
          s.addEventListener('click', () => {
            const i = document.getElementById(s.dataset.go);
            i &&
              (i.classList.add('on'),
              t.classList.add('sub'),
              (t.scrollTop = 0),
              f('.dw-back', i)?.focus({ preventScroll: !0 }));
          }),
        ),
        g('.dw-back', t).forEach((s) => s.addEventListener('click', e)),
        addEventListener('keydown', (s) => {
          s.key !== 'Escape' ||
            !t.classList.contains('open') ||
            (t.classList.contains('sub') ? e() : (o(!1), n?.focus()));
        }),
        matchMedia('(min-width:861px)').addEventListener('change', (s) => {
          s.matches && o(!1);
        })));
  }
  (g('.mcard').forEach((t) =>
    t.addEventListener('pointermove', (n) => {
      const e = t.getBoundingClientRect();
      (t.style.setProperty('--mx', n.clientX - e.left + 'px'),
        t.style.setProperty('--my', n.clientY - e.top + 'px'));
    }),
  ),
    (function () {
      const n = f('.hero-stroom');
      if (!n) return;
      if (innerWidth <= 1e3) return n.remove();
      const e = n.getContext('2d'),
        o = f('.hero'),
        s = document.createElement('canvas'),
        i = document.createElement('canvas'),
        a = i.getContext('2d'),
        l = 26,
        r = 13,
        c = [
          '통관 대기',
          '주소 확인',
          '출발 지연',
          '라벨 다시 인쇄',
          '수량 다시 세기',
          '재고 부족',
        ];
      let h,
        d,
        E,
        S,
        m,
        M = 0,
        w = 0,
        C = 0,
        T = 0,
        y = 0,
        p = 0,
        k = 0;
      const I = [],
        H = [],
        N = Math.PI * 0.86,
        D = Math.PI * 1.13,
        $ = (x, L) => {
          const b = d * (0.3 + ((x + 0.5) / r) * 0.74),
            P = S + (b - d * 0.68) * 0.42;
          return P + (b - P) * Math.pow(W(E, -h * 0.1, L), 1.3) + Math.sin(L * 0.006 + x) * 5;
        },
        z = (x) => {
          const L = document.createElement('canvas');
          L.width = L.height = 64;
          const b = L.getContext('2d'),
            P = b.createRadialGradient(32, 32, 0, 32, 32, 32);
          return (
            P.addColorStop(0, `rgba(${x},.75)`),
            P.addColorStop(0.35, `rgba(${x},.2)`),
            P.addColorStop(1, `rgba(${x},0)`),
            (b.fillStyle = P),
            b.fillRect(0, 0, 64, 64),
            L
          );
        },
        U = z('91,228,255'),
        at = z('255,92,104'),
        Z = (x, L, b) =>
          Object.assign(x, {
            i: Math.floor(K(L, 13 + k) * r),
            x: b ? K(L, 7) * 0.72 : -0.04 - K(L, k) * 0.16,
            z: 0.45 + 0.55 * K(L, 3 + k),
            rood: K(L, 11 + k) > 0.84,
            gemeld: !1,
          }),
        ot = Array.from({ length: 15 }, (x, L) => Z({ k: L }, L, !0));
      function G() {
        const x = Math.min(devicePixelRatio, 1.5),
          L = o.getBoundingClientRect();
        ((h = L.width),
          (d = L.height),
          (E = h * 0.68),
          (S = d * 0.75),
          (m = Math.min(d * 0.76, h * 0.5)));
        for (const R of [n, s]) ((R.width = h * x), (R.height = d * x));
        (e.setTransform(x, 0, 0, x, 0, 0),
          (i.width = Math.ceil((h * 0.78) / l)),
          (i.height = Math.ceil(d / l)),
          (C = 0));
        const b = s.getContext('2d');
        b.setTransform(x, 0, 0, x, 0, 0);
        for (let R = 0; R < r; R++) {
          const O = b.createLinearGradient(0, 0, E, 0),
            v = R % 4 === 1 ? 0.3 : 0.13;
          (O.addColorStop(0, `rgba(91,190,235,${v * 0.4})`),
            O.addColorStop(0.38, `rgba(91,214,255,${v})`),
            O.addColorStop(0.74, 'rgba(91,214,255,0)'),
            (b.lineWidth = R % 4 === 1 ? 1.4 : 1),
            (b.strokeStyle = O),
            b.beginPath());
          for (let u = 0; u <= E; u += 10) b.lineTo(u, $(R, u));
          b.stroke();
        }
        const P = (R, O, v, u) => {
          const A = b.createLinearGradient(0, S - m * 0.42, 0, S + m * 0.44);
          (A.addColorStop(0, 'rgba(91,228,255,0)'),
            A.addColorStop(0.35, `rgba(150,240,255,${u})`),
            A.addColorStop(0.75, `rgba(60,170,230,${u})`),
            A.addColorStop(1, 'rgba(60,170,230,0)'),
            (b.strokeStyle = A),
            (b.lineWidth = O),
            b.setLineDash(v),
            b.beginPath(),
            b.arc(E, S, R, N, D),
            b.stroke(),
            b.setLineDash([]));
        };
        (P(m, 1.5, [], 0.8),
          P(m + 12, 6, [1.5, 7.5], 0.5),
          P(m + 26, 1, [], 0.22),
          P(m - 9, 1, [2, 10], 0.4));
      }
      const ct = (x, L, b, P) => {
        e.beginPath();
        for (const [R, O] of [
          [-1, -1],
          [1, -1],
          [1, 1],
          [-1, 1],
        ])
          (e.moveTo(x + R * b, L + O * (b - P)),
            e.lineTo(x + R * b, L + O * b),
            e.lineTo(x + R * (b - P), L + O * b));
        e.stroke();
      };
      function Q(x) {
        M = F ? 0 : requestAnimationFrame(Q);
        const L = Math.min(0.05, (x - w) / 1e3 || 0.016);
        if (x - w < 15) return;
        w = x;
        const b = x / 1e3;
        ((p = F ? 1 : Math.min(1, p + L / 1.4)),
          (T += (y - T) * 0.06),
          (x - C > 90 || !C) &&
            ((C = x),
            Mt(
              a,
              b,
              (v, u) =>
                W(0.86, 0.02, v) *
                W(0.12, 0.8, u) *
                (0.3 + 0.42 * W(0.8, 0, Math.hypot(v, (u - 0.82) * 0.8))),
            )),
          e.clearRect(0, 0, h, d),
          (e.globalAlpha = p),
          (e.imageSmoothingEnabled = !1),
          e.drawImage(i, 0, 0, i.width * l, i.height * l),
          (e.imageSmoothingEnabled = !0),
          e.drawImage(s, 0, 0, h, d));
        const P = Math.PI * (1 + 0.1 * Math.sin(b * 0.7)),
          R = E + Math.cos(P) * m,
          O = S + Math.sin(P) * m;
        ((e.globalCompositeOperation = 'lighter'),
          (e.globalAlpha = p * 0.8),
          e.drawImage(U, R - 90, O - 90, 180, 180),
          (e.lineCap = 'round'),
          (e.strokeStyle = '#D9FBFF'));
        for (let v = 1; v < 6; v++)
          ((e.globalAlpha = p * 0.2),
            (e.lineWidth = 3),
            e.beginPath(),
            e.arc(E, S, m, P - 0.022 * v, P + 0.022 * v),
            e.stroke());
        for (const v of ot) {
          v.x += (0.022 + 0.036 * v.z) * L * (1 + T);
          const u = v.x * E * 1.1,
            A = $(v.i, u),
            lt = Math.hypot(u - E, A - S),
            et = W(m * 0.52, m * 0.8, lt) * W(-0.05, 0.03, v.x) * (0.35 + 0.65 * v.z);
          if (
            lt < m &&
            !v.gemeld &&
            ((v.gemeld = !0),
            v.rood &&
            A > d * 0.45 &&
            A < d - 165 &&
            I.length < 1 &&
            !I.some((st) => Math.abs(st.y - A) < 58)
              ? I.push({ x: u, y: A, t: 0, naam: c[k++ % c.length] })
              : u > 0 && H.push([u, A, 0]),
            v.rood)
          ) {
            Z(v, v.k + ++k);
            continue;
          }
          if (lt < m * 0.52) {
            Z(v, v.k + ++k);
            continue;
          }
          const j = 2 + 3.4 * v.z,
            dt = 50 + 130 * v.z;
          ((e.strokeStyle = v.rood ? '#FF6B75' : v.z > 0.75 ? '#8DF0FF' : '#4FB8E0'),
            (e.lineWidth = 0.8 + 1.2 * v.z));
          for (let st = 0; st < 6; st++) {
            const Rt = u - (dt * st) / 6,
              Bt = u - (dt * (st + 1)) / 6;
            ((e.globalAlpha = p * et * Math.pow(1 - st / 6, 1.6) * 0.9),
              e.beginPath(),
              e.moveTo(Rt, $(v.i, Rt)),
              e.lineTo(Bt, $(v.i, Bt)),
              e.stroke());
          }
          e.globalAlpha = p * et * 0.85;
          const mt = j * 9;
          (e.drawImage(v.rood ? at : U, u - mt / 2, A - mt / 2, mt, mt),
            (e.globalAlpha = p * et),
            (e.fillStyle = v.rood ? '#FFD5D8' : '#EFFDFF'),
            e.beginPath(),
            e.roundRect(u - j / 2, A - j / 2, j, j, 1.2),
            e.fill());
        }
        for (let v = H.length - 1; v >= 0; v--) {
          const u = H[v];
          if (((u[2] += L / 0.7), u[2] >= 1)) {
            H.splice(v, 1);
            continue;
          }
          const A = 40 * (1 - u[2]) + 12;
          ((e.globalAlpha = p * (1 - u[2]) * 0.8),
            e.drawImage(U, u[0] - A, u[1] - A, A * 2, A * 2));
        }
        ((e.globalCompositeOperation = 'source-over'),
          (e.lineCap = 'butt'),
          (e.font = '500 11.5px "JetBrains Mono","SoGIntro",monospace'),
          (e.textBaseline = 'middle'));
        for (let v = I.length - 1; v >= 0; v--) {
          const u = I[v];
          if (((u.t += L), u.t > 3.6)) {
            I.splice(v, 1);
            continue;
          }
          const A = 1 - Math.pow(1 - Math.min(1, u.t / 0.45), 3),
            lt = W(3.6, 3.1, u.t),
            et = e.measureText(u.naam).width + 34,
            j = u.x - 34 - et,
            dt = p * lt;
          ((e.globalAlpha = dt * 0.7),
            e.drawImage(at, u.x - 34, u.y - 34, 68, 68),
            (e.globalAlpha = dt),
            (e.fillStyle = '#FF5C68'),
            e.beginPath(),
            e.roundRect(u.x - 4, u.y - 4, 8, 8, 2),
            e.fill(),
            (e.strokeStyle = '#FF7E88'),
            (e.lineWidth = 1.6),
            ct(u.x, u.y, 44 - 30 * A, 6),
            e.beginPath(),
            e.moveTo(u.x - 16, u.y),
            e.lineTo(u.x - 16 - 18 * A, u.y),
            e.stroke(),
            !(A < 0.35 || j < 6) &&
              (e.save(),
              e.beginPath(),
              e.rect(j + et * (1 - A), u.y - 16, et * A + 1, 32),
              e.clip(),
              (e.fillStyle = 'rgba(20,9,20,.9)'),
              e.beginPath(),
              e.roundRect(j, u.y - 14, et, 28, 7),
              e.fill(),
              (e.strokeStyle = 'rgba(255,110,122,.7)'),
              (e.lineWidth = 1),
              e.stroke(),
              (e.fillStyle = '#FF5C68'),
              e.fillRect(j + 11, u.y - 3.5, 7, 7),
              (e.fillStyle = '#FFE3E6'),
              e.fillText(u.naam, j + 25, u.y + 0.5),
              e.restore()));
        }
        e.globalAlpha = 1;
      }
      if (
        (G(),
        addEventListener('resize', () => {
          n.isConnected && (G(), F && Q(4e3));
        }),
        o.addEventListener('pointermove', (x) => {
          y = 1 - Math.min(1, x.clientX / innerWidth / 0.6);
        }),
        F)
      )
        return Q(4e3);
      new IntersectionObserver((x) => {
        (cancelAnimationFrame(M),
          (M = 0),
          x[0].isIntersecting && ((w = performance.now()), (M = requestAnimationFrame(Q))));
      }).observe(o);
    })(),
    matchMedia('(hover:hover)').matches &&
      g('.mcard,.bcard,.grid-tiles>div,div.b3,.pcard,.xtile,.vt').forEach((t) => {
        const e = document.createElement('canvas'),
          o = document.createElement('i'),
          s = e.getContext('2d'),
          i = t.matches('.t-ice .vt:not(.v0),.res-d .vt.v0,.res-d .vt.v3:not([data-k])'),
          a = f('p', t);
        if (
          ((o.className = 'spir' + (i ? ' spir-l' : '')),
          o.setAttribute('aria-hidden', 'true'),
          o.append(e),
          t.prepend(o),
          t.classList.add('golft'),
          i || t.classList.add('golf-d'),
          t.matches('.mcard'))
        ) {
          const p = document.createElement('i');
          ((p.className = 'mc-b'), o.after(p), t.classList.add('mc'));
        }
        let l = 0,
          r = 0,
          c = [],
          h,
          d = 0,
          E = 0,
          S = 0,
          m = 0,
          M = !1;
        const w = () => {
            const p = Math.ceil(t.clientWidth / 17),
              k = Math.ceil(t.clientHeight / 17) + 5;
            if ((p === l && k === r) || !p) return;
            ((l = e.width = p),
              (r = e.height = k),
              (e.style.width = p * 17 + 'px'),
              (e.style.height = k * 17 + 'px'),
              (h = s.createImageData(p, k)));
            const I = p * 0.72,
              H = k * 0.26,
              N = Math.hypot(Math.max(I, p - I), Math.max(H, k - H));
            c = Array.from({ length: p * k }, (D, $) => {
              const z = ($ % p) + 0.5 - I,
                U = (($ / p) | 0) + 0.5 - H;
              return [Math.hypot(z, U) / N, Math.atan2(U, z)];
            });
          },
          C = (p) => {
            if (((d = M ? requestAnimationFrame(C) : 0), p - m < 30)) return;
            m = p;
            const k = F ? 9 : (p - S) / 1e3,
              I = F ? 1 : (p - E) / 1e3,
              H = Math.max(0, 1 - k / 1.25),
              N = h.data;
            for (let D = 0, $ = 0; D < c.length; D++, $ += 4) {
              const [z, U] = c[D],
                at = Math.max(0, Math.sin(z * 15 - U - I * 1.15)) * (1.05 - z * 0.55),
                Z = Math.round(at * 3) / 3,
                ot = z - 0.06 - k * 1.05,
                G = Math.round(Math.exp((-ot * ot) / 0.016) * H * 4) / 4;
              i
                ? ((N[$] = 14),
                  (N[$ + 1] = 127),
                  (N[$ + 2] = 166),
                  (N[$ + 3] = Math.min(255, Z * 26 + G * 74)))
                : ((N[$] = 4 + Z * 5 + G * 24),
                  (N[$ + 1] = 9 + Z * 36 + G * 112),
                  (N[$ + 2] = 16 + Z * 46 + G * 132),
                  (N[$ + 3] = 255));
            }
            (s.putImageData(h, 0, 0), F && (cancelAnimationFrame(d), (d = 0)));
          },
          T = () => {
            (w(),
              l &&
                (t.matches('.mcard') && a && a.style.setProperty('--ph', a.scrollHeight + 'px'),
                (M = !0),
                (S = performance.now()),
                (E ||= S),
                (m = 0),
                t.classList.add('golf-aan'),
                d || (d = requestAnimationFrame(C))));
          },
          y = () => {
            (t.classList.remove('golf-aan'),
              setTimeout(() => {
                t.classList.contains('golf-aan') || (M = !1);
              }, 420));
          };
        (t.addEventListener('pointerenter', (p) => {
          p.pointerType !== 'touch' && T();
        }),
          t.addEventListener('pointerleave', y),
          t.addEventListener('focus', () => {
            t.matches(':focus-visible') && T();
          }),
          t.addEventListener('blur', () => {
            t.matches(':hover') || y();
          }));
      }),
    F ||
      g('.btn').forEach((t) => {
        (t.addEventListener('pointermove', (n) => {
          const e = t.getBoundingClientRect();
          t.style.transform = `translate(${(n.clientX - e.left - e.width / 2) * 0.12}px,${(n.clientY - e.top - e.height / 2) * 0.2}px)`;
        }),
          t.addEventListener('pointerleave', () => {
            t.style.transform = '';
          }),
          (t.style.transition = 'transform .4s cubic-bezier(.2,.8,.2,1)'));
      }));
  function bt(t, n = {}) {
    const e = t.getContext('2d'),
      o = n.color || '#C9F8FF',
      s = n.glow || 'rgba(91,228,255,.85)';
    let i = [],
      a = 0,
      l = 0,
      r = 0,
      c = '',
      h = 0,
      d = 1,
      E = 0,
      S = 0;
    function m(C) {
      const T = n.rows || 20,
        y = 4,
        p = 0.72,
        k = C.split(`
`),
        I = (T / p) * y,
        H = `700 ${I}px "Space Grotesk", "SoGIntro", sans-serif`,
        N = document.createElement('canvas'),
        D = N.getContext('2d', { willReadFrequently: !0 });
      D.font = H;
      const $ = Math.ceil(Math.max(...k.map((L) => D.measureText(L).width)) / y + 4) * y,
        z = Math.round(T * 1.45) * y;
      ((N.width = $),
        (N.height = z * k.length + 4 * y),
        (D.font = H),
        (D.fillStyle = '#fff'),
        (D.textAlign = 'center'),
        (D.textBaseline = 'alphabetic'),
        k.forEach((L, b) => D.fillText(L, $ / 2, 2 * y + b * z + T * y + (z - T * y) / 2)));
      const U = D.getImageData(0, 0, N.width, N.height).data,
        at = N.width / y,
        Z = Math.floor(N.height / y),
        ot = [];
      let G = 1e9,
        ct = 0,
        Q = 1e9,
        x = 0;
      for (let L = 0; L < Z; L++)
        for (let b = 0; b < at; b++) {
          let P = 0;
          for (let R = 0; R < y; R++)
            for (let O = 0; O < y; O++) P += U[((L * y + R) * N.width + b * y + O) * 4 + 3];
          P / (y * y) > 118 &&
            (ot.push([b, L]),
            (G = Math.min(G, b)),
            (ct = Math.max(ct, b)),
            (Q = Math.min(Q, L)),
            (x = Math.max(x, L)));
        }
      return {
        cells: ot.map(([L, b]) => [L - G, b - Q, Math.random()]),
        cols: ct - G + 1,
        rows: x - Q + 1,
      };
    }
    function M(C) {
      c = C;
      const T = t.getBoundingClientRect();
      let y = Math.min(devicePixelRatio, 2);
      const p = m(C);
      for (
        i = p.cells, a = p.cols, l = p.rows;
        y < 4 && T.width && (T.width * y * (n.fill || 0.9)) / a < 3;
      )
        y *= 2;
      ((t.width = Math.round(T.width * y)),
        (t.height = Math.round(T.height * y)),
        (d = Math.max(
          1,
          Math.floor(Math.min((t.width * (n.fill || 0.9)) / a, (t.height * 0.86) / l)),
        )),
        (E = Math.round((t.width - a * d) / 2)),
        (S = Math.round((t.height - l * d) / 2)),
        i.sort((k, I) => k[0] + k[2] * 14 - (I[0] + I[2] * 14)),
        (r = performance.now()),
        cancelAnimationFrame(h),
        (h = requestAnimationFrame(w)));
    }
    function w(C) {
      const T = F ? 1 : J((C - r) / (n.dur || 900), 0, 1),
        y = Math.floor(i.length * T),
        p = n.gap ?? Math.max(1, Math.round(d * 0.14));
      (e.clearRect(0, 0, t.width, t.height),
        n.blur !== 0 && ((e.shadowColor = s), (e.shadowBlur = d * 1.6)));
      for (let k = 0; k < y; k++) {
        const I = i[k],
          H = k > y - i.length * 0.06;
        ((e.fillStyle = H && T < 1 ? n.flash || '#ffffff' : o),
          e.fillRect(E + I[0] * d, S + I[1] * d, d - p, d - p));
      }
      T < 1 && (h = requestAnimationFrame(w));
    }
    return (
      addEventListener('resize', () => c && M(c)),
      {
        set: (C) =>
          document.fonts
            ? Promise.all([
                document.fonts.load('700 40px "Space Grotesk"'),
                document.fonts.load('700 40px "SoGIntro"', C),
              ]).then(() => M(C))
            : M(C),
      }
    );
  }
  window.PixelText = bt;
  const q = f('.issue');
  if (q) {
    const t = bt(f('canvas.crt', q), { fill: 0.88, rows: 20 }),
      n = JSON.parse(q.dataset.phrases),
      e = f('.glow', q),
      o = g('.snip', q),
      s = g('.step-label i', q),
      i = f('.issue-final', q),
      a = f('.frame', q);
    let l = -1;
    const r = () => {
      const c = q.getBoundingClientRect(),
        h = J(-c.top / (c.height - innerHeight), 0, 0.999),
        d = Math.floor(h * (n.length + 1));
      if (d !== l)
        if (((l = d), s.forEach((E, S) => E.classList.toggle('on', S <= d)), d < n.length)) {
          ((a.style.opacity = 1),
            i.classList.remove('in'),
            t.set(n[d]),
            e.classList.toggle('low', d % 2 === 1),
            (q.dataset.tone = ['info', 'risk', 'warn', 'risk'][d] || 'info'));
          const E = f('.hud-n', q);
          (E && (E.textContent = String(d + 1).padStart(2, '0')),
            o.forEach((S, m) => S.classList.toggle('in', (m + d) % 2 === 0)));
        } else
          ((a.style.opacity = 0),
            i.classList.add('in'),
            o.forEach((E) => E.classList.remove('in')));
    };
    ((a.style.transition = 'opacity .6s'), addEventListener('scroll', r, { passive: !0 }), r());
  }
  g('.stream').forEach((t) => {
    let n = '';
    for (let e = 0; e < 120; e++)
      n += ((Math.random() * 4294967295) >>> 0).toString(16).padStart(8, '0') + '\\a';
    t.style.setProperty('--txt', `"${n}"`);
  });
  const Et = g('.stack .card');
  Et.length &&
    !F &&
    addEventListener(
      'scroll',
      () => {
        Et.forEach((t, n) => {
          const e = Et[n + 1];
          if (!e) return;
          const o = J(
            (t.getBoundingClientRect().bottom - e.getBoundingClientRect().top) / t.offsetHeight,
            0,
            1,
          );
          ((t.style.transform = `scale(${1 - o * 0.05})`),
            (t.style.filter = `brightness(${1 - o * 0.45})`));
        });
      },
      { passive: !0 },
    );
  const it = f('.mbp');
  if (it) {
    const t = f('.kbd', it),
      n = [
        [
          'esc:1.5',
          'F1',
          'F2',
          'F3',
          'F4',
          'F5',
          'F6',
          'F7',
          'F8',
          'F9',
          'F10',
          'F11',
          'F12',
          '\u23FB',
        ],
        [
          '~|`',
          '!|1',
          '@|2',
          '#|3',
          '$|4',
          '%|5',
          '^|6',
          '&|7',
          '*|8',
          '(|9',
          ')|0',
          '_|-',
          '+|=',
          'delete:1.6',
        ],
        ['tab:1.6', 'Q', 'W', 'E', 'R', 'T', 'Y', 'U', 'I', 'O', 'P', '{|[', '}|]', '||\\'],
        ['caps lock:1.9', 'A', 'S', 'D', 'F', 'G', 'H', 'J', 'K', 'L', ':|;', `"|'`, 'return:1.9'],
        ['shift:2.45', 'Z', 'X', 'C', 'V', 'B', 'N', 'M', '<|,', '>|.', '?|/', 'shift:2.45'],
        [
          'fn',
          'control',
          'option',
          'command:1.3',
          ' :5.2',
          'command:1.3',
          'option',
          '\u25C0',
          '\u25B2\u25BC',
          '\u25B6',
        ],
      ],
      e = (i) => {
        const a = i.match(/^(.*):(\d+(?:\.\d+)?)$/),
          l = a ? a[1] : i,
          r = a ? +a[2] : 1,
          c = l.length > 1 ? l.indexOf('|', l.startsWith('|') ? 1 : 0) : -1;
        return {
          w: r,
          top: c > 0 ? l.slice(0, c) : '',
          bot: c > 0 ? l.slice(c + 1) : l,
        };
      };
    t.innerHTML = n
      .map((i, a) => {
        const l = i.map(e);
        return (
          `<div class="row${a === 0 ? ' fn' : ''}" style="grid-template-columns:${l.map((r) => r.w + 'fr').join(' ')}">` +
          l
            .map((r) => `<span class="k"><small>${r.top}</small><span>${r.bot}</span></span>`)
            .join('') +
          '</div>'
        );
      })
      .join('');
    const o = () => {
      const i = t.clientWidth / 15.6;
      t.style.setProperty('--kh', (i * 0.9).toFixed(1) + 'px');
    };
    (o(), new ResizeObserver(o).observe(t));
    const s = g('.k', t).filter((i) => /^[A-Z]$/.test(i.textContent.trim()));
    (F ||
      setInterval(() => {
        const i = s[(Math.random() * s.length) | 0];
        (i.classList.add('lit'), setTimeout(() => i.classList.remove('lit'), 260));
      }, 220),
      addEventListener(
        'scroll',
        () => {
          const i = it.getBoundingClientRect(),
            a = J(1 - (i.top - innerHeight * 0.1) / (innerHeight * 0.7), 0, 1);
          (it.style.setProperty('--lid', -58 + 58 * a + 'deg'),
            it.style.setProperty('--on', (0.25 + 0.75 * a).toFixed(2)));
        },
        { passive: !0 },
      ));
  }
  const At = f('.vision .sparks');
  if (At) {
    let t = '';
    for (let n = 1; n < 4; n++)
      for (let e = 1; e < 12; e++)
        (n * 7 + e * 3) % 4 !== 0 &&
          (t += `<i style="left:${(e / 12) * 100}%;top:${(n / 4) * 100}%;--d:${((n * 5 + e * 2) % 9) * 0.38}s"></i>`);
    At.innerHTML = t;
  }
  const ht = f('.vision');
  if (ht) {
    vt.observe(ht);
    const t = g('.word span', ht);
    let n = 0;
    F ||
      setInterval(() => {
        ht.classList.contains('in') &&
          (t.forEach((e, o) => e.classList.toggle('scan', o === n % (t.length + 4))), n++);
      }, 160);
  }
  (addEventListener('pageswap', () => {
    const t = f('.dock');
    t && (t.style.viewTransitionName = 'sog-menu');
  }),
    g('.dd').forEach((t) => {
      const n = f('button', t);
      let e = 0,
        o = 0;
      if (matchMedia('(hover: hover) and (pointer: fine)').matches) {
        const s = (i) => i.classList.toggle('hov', !1);
        (t.addEventListener('pointerenter', () => {
          (clearTimeout(e), clearTimeout(o));
          const i = g('.dd.hov').some((a) => a !== t);
          o = setTimeout(
            () => {
              (g('.dd.hov').forEach((a) => {
                a !== t && s(a);
              }),
                t.classList.add('hov'));
            },
            i ? 0 : 60,
          );
        }),
          t.addEventListener('pointerleave', () => {
            (clearTimeout(o), clearTimeout(e), (e = setTimeout(() => s(t), 220)));
          }));
      }
      n.addEventListener('click', (s) => {
        s.stopPropagation();
        const i = !t.classList.contains('open');
        (g('.dd.open').forEach((a) => a.classList.remove('open')),
          t.classList.toggle('open', i),
          n.setAttribute('aria-expanded', i));
      });
    }),
    document.addEventListener('click', (t) => {
      t.target.closest('.dd') ||
        g('.dd.open').forEach((n) => {
          (n.classList.remove('open'), f('button', n).setAttribute('aria-expanded', !1));
        });
    }),
    addEventListener('keydown', (t) => {
      t.key === 'Escape' && g('.dd.open').forEach((n) => n.classList.remove('open'));
    }),
    g('[role=tablist]').forEach((t) => {
      const n = g('[role=tab]', t),
        e = (o) => {
          n.forEach((s) => {
            (s.setAttribute('aria-selected', s === o),
              (s.tabIndex = s === o ? 0 : -1),
              f('#' + s.getAttribute('aria-controls')).classList.toggle('on', s === o));
          });
        };
      (n.forEach((o) => o.addEventListener('click', () => e(o))),
        t.addEventListener('keydown', (o) => {
          const s = n.indexOf(document.activeElement);
          s < 0 ||
            ((o.key === 'ArrowDown' || o.key === 'ArrowRight') &&
              (n[(s + 1) % n.length].focus(), e(n[(s + 1) % n.length])),
            (o.key === 'ArrowUp' || o.key === 'ArrowLeft') &&
              (n[(s + n.length - 1) % n.length].focus(), e(n[(s + n.length - 1) % n.length])));
        }));
    }));
  const $t = f('.hero-moon');
  if ($t) {
    const t = document.createElement('canvas');
    t.width = t.height = 40;
    const n = t.getContext('2d');
    for (let e = 0; e < 40; e++)
      for (let o = 0; o < 40; o++) {
        const s = Math.hypot(o - 19.5, e - 19.5) / 19.5 + (Math.random() - 0.5) * 0.07;
        if (s > 1) continue;
        const i = Math.pow(1 - s, 2.2),
          a = Math.round(i * 6) / 6;
        a <= 0 ||
          ((n.fillStyle = `rgba(${Math.round(91 + 120 * a)},${Math.round(228 + 20 * a)},255,${(a * 0.55).toFixed(3)})`),
          n.fillRect(o, e, 1, 1));
      }
    $t.style.setProperty('--moon', `url(${t.toDataURL()})`);
  }
  // 상태 묶음마다 도시 위에 띄울 그림과 길의 색
  const GROUP = {
      late: { icon: 'truck', color: [1, 0.35, 0.47] },
      stopped: { icon: 'label', color: [0.9, 0.47, 0.85] },
      customs: { icon: 'container', color: [1, 0.76, 0.3] },
      hub: { icon: 'ship', color: [0.63, 0.52, 1] },
      moving: { icon: 'plane', color: [0.36, 0.72, 1] },
      ready: { icon: 'box', color: [0.55, 0.72, 0.8] },
      back: { icon: 'pallet', color: [0.95, 0.96, 0.97] },
      done: { icon: 'pin', color: [0.21, 0.82, 0.5] },
    },
    sum = (groups) => Object.values(groups).reduce((all, count) => all + count, 0);
  /** 도시별 건수를 지구본이 그릴 도시와 길로 바꾼다. */
  function globeOf(cities) {
    const abroad = cities.filter((city) => !city.domestic),
      home = cities
        .filter((city) => city.domestic)
        .reduce((all, city) => all + sum(city.groups), 0),
      seoul = {
        name: '서울 · 본 창고',
        net: `해외 ${abroad.reduce((all, city) => all + sum(city.groups), 0)}건 · 국내 ${home}건`,
        lat: 37.57,
        lon: 126.98,
        icons: ['pallet', 'box', 'label', 'truck', 'plane', 'box', 'container', 'pallet'],
      };
    return {
      sites: [
        seoul,
        ...abroad.map(({ name, lat, lon, groups }) => {
          const late = groups.late ?? 0,
            stopped = groups.stopped ?? 0;
          return {
            name,
            net: `배송 ${sum(groups)}건`,
            lat,
            lon,
            icons: Object.keys(GROUP)
              .filter((id) => groups[id])
              .map((id) => GROUP[id].icon),
            issue: stopped ? `보류 ${stopped}건` : late ? `지연 ${late}건` : '',
            status: stopped ? 3 : 2,
          };
        }),
      ],
      arcs: abroad.map(({ groups }, n) => ({
        path: [0, n + 1],
        color: GROUP[Object.keys(GROUP).find((id) => groups[id]) ?? 'moving'].color,
      })),
    };
  }
  /** 지구본을 실제 배송 자료로 그리고 20초마다 다시 본다. 서버가 없거나 끊기면 예시나 마지막 자료를 그대로 둔다. */
  async function liveGlobe(canvas, options) {
    let scene = null,
      last = '';
    const ask = async () => {
      try {
        const response = await fetch('/api/public/deliveries', { cache: 'no-store' });
        if (!response.ok) return;
        const text = await response.text();
        const { cities } = JSON.parse(text);
        if (text === last || !cities.length) return;
        last = text;
        Object.assign(options, { data: globeOf(cities), rich: true, view: scene?.view() });
        scene?.dispose();
        scene = NetScene(canvas, options);
        for (const note of g('[data-globe-note]'))
          note.textContent = '지구 위의 도시와 건수는 지금 배송 화면의 자료입니다.';
      } catch {
        // 연결이 없거나 답이 자료가 아닐 때(서버 없는 데모)
      }
    };
    if (window.SOG_GPU) await Promise.race([ask(), new Promise((done) => setTimeout(done, 1500))]);
    scene ??= NetScene(canvas, options);
    if (!scene) return f('.hero').classList.add('nogl');
    setInterval(() => document.hidden || ask(), 20_000);
  }
  if (window.GL) {
    const t = f('.hero canvas.gl');
    if (t && window.NetScene) {
      const a = { labels: f('.risk-layer'), pointer: f('.hero') },
        l = () => {
          const r = innerWidth < 700,
            c = !r && innerWidth < 1e3;
          ((a.dist = r ? 74 : c ? 56 : void 0),
            (a.shiftX = r ? 0.08 : c ? 0.22 : void 0),
            (a.shiftY = r ? 0.5 : c ? 0.52 : void 0));
          const h = r && f('.hero .btn');
          if (h) {
            const d = t.getBoundingClientRect(),
              E = h.getBoundingClientRect().bottom - d.top + 26;
            a.shiftY = J(0.494 - (1 - (2 * E) / d.height), 0.4, 0.6);
          }
        };
      (l(),
        addEventListener('resize', l),
        document.fonts && document.fonts.ready.then(l),
        liveGlobe(t, a));
    }
    const n = f('.vision canvas');
    (n && GL.mount(n, GL.IRIS, { pointerTarget: document.body, scale: 1 }),
      g('.stack .card canvas').forEach((a) =>
        GL.mount(a, GL.BLOCKS, {
          scale: 0.5,
          uniforms: {
            uA: JSON.parse(a.dataset.a),
            uB: JSON.parse(a.dataset.b),
            uC: JSON.parse(a.dataset.c),
          },
        }),
      ));
    const e = f('.final canvas.tunnel');
    e && GL.mount(e, GL.TUNNEL, { scale: Math.min(devicePixelRatio, 1.25) });
    const o = {
        pixels: GL.PIXELS,
        waves: GL.WAVES,
        grid: GL.GRID,
        scangrid: GL.SCANGRID,
        dots: GL.DOTS,
        blocks: GL.BLOCKS,
      },
      s = {
        cyan: { uBg: [0.357, 0.894, 1], uLine: [0.02, 0.16, 0.24] },
        ice: { uBg: [0.89, 0.965, 1], uLine: [0.07, 0.45, 0.62] },
        ink: { uBg: [0.02, 0.04, 0.08], uLine: [0.36, 0.9, 1] },
        blocks: {
          uA: [0.03, 0.07, 0.12],
          uB: [0.18, 0.6, 0.85],
          uC: [0.5, 0.45, 1],
        },
      };
    g('canvas.sfx').forEach((a) =>
      GL.mount(a, o[a.dataset.fx] || GL.WAVES, {
        scale: a.dataset.fx === 'grid' ? Math.min(devicePixelRatio, 1.5) : 0.5,
        pointerTarget: a.parentElement,
        uniforms: Object.assign(
          a.dataset.fx === 'grid' ? { uK: Math.min(devicePixelRatio, 1.5) } : {},
          s[a.dataset.tone || 'cyan'],
        ),
      }),
    );
  }
  const ut = f('.final canvas.crt');
  if (ut) {
    const t = bt(ut, {
      fill: 0.96,
      rows: 22,
      color: '#04121C',
      flash: '#ffffff',
      blur: 0,
      dur: 1300,
    });
    new IntersectionObserver(
      (n, e) => {
        n[0].isIntersecting &&
          (t.set(
            ut.dataset.text.replace(
              /\\n/g,
              `
`,
            ),
          ),
          e.disconnect());
      },
      { threshold: 0.3 },
    ).observe(ut);
  }
})();
