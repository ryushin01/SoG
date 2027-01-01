/* SecureVision(secvision.online, MK Vision Studio)의 화면 코드를 허락받아 가져와 SoG의 자료와 글에 맞게 고쳤습니다. 숫자 상자의 그림입니다. */
(() => {
  const y = document.querySelector('.blokken');
  if (!y || !window.SOG_DATA) return;
  const C = matchMedia('(prefers-reduced-motion:reduce)').matches,
    A = new Intl.NumberFormat('ko-KR'),
    v = (o, c, n) => Math.min(n, Math.max(c, o)),
    w = (o) => 1 - Math.pow(1 - o, 3);
  function P(o, c, { doorlopend: n = !1, duur: h = 1600 } = {}) {
    const r = o.getContext('2d');
    let i = 0,
      g = 0,
      e = 0,
      t = 0,
      X = !1;
    const d = () => {
        const m = o.getBoundingClientRect(),
          l = Math.min(devicePixelRatio || 1, 2);
        o.offsetWidth &&
          ((i = o.offsetWidth),
          (g = o.offsetHeight),
          (o.width = i * l),
          (o.height = g * l),
          r.setTransform(l, 0, 0, l, 0, 0));
      },
      M = () => (C ? 1 : v((performance.now() - e) / h, 0, 1)),
      a = () => {
        ((t = 0),
          i || d(),
          r.clearRect(0, 0, i, g),
          c(r, i, g, M(), (performance.now() - e) / 1e3),
          X && (M() < 1 || (n && !C)) && (t = requestAnimationFrame(a)));
      },
      s = () => {
        t || (t = requestAnimationFrame(a));
      };
    return (
      new ResizeObserver(() => {
        (d(), e && s());
      }).observe(o),
      new IntersectionObserver(
        (m) => {
          ((X = m[0].isIntersecting), X && (e || (e = performance.now()), s()));
        },
        { threshold: 0.15 },
      ).observe(o),
      s
    );
  }
  {
    const o = y.querySelector('.c-cve'),
      c = y.querySelector('.bl-jaar'),
      n = SOG_DATA.daily,
      h = Math.max(...n.map((t) => t[1])),
      r = c.textContent;
    let i = -1;
    const g = P(o, (t, X, d, M) => {
        const a = X / n.length,
          s = a > 14 ? 3 : 2,
          m = a - s,
          l = Math.floor(d / a);
        (n.forEach(([, k], S) => {
          const u = Math.max(1, Math.round((k / h) * l)),
            f = u * w(v(M * 1.7 - (S / n.length) * 0.7, 0, 1));
          for (let b = 0; b < Math.ceil(f); b++) {
            const p = b / l;
            ((t.globalAlpha = Math.min(1, f - b) * (i >= 0 && i !== S ? 0.35 : 1)),
              (t.fillStyle =
                i === S
                  ? '#050A14'
                  : `rgb(${(91 - 81 * p) | 0},${(228 - 85 * p) | 0},${(255 - 64 * p) | 0})`),
              t.fillRect(S * a + s / 2, d - (b + 1) * a + s, m, m));
          }
        }),
          (t.globalAlpha = 1));
      }),
      e = (t) => {
        const X = o.getBoundingClientRect(),
          d = v(Math.floor(((t.clientX - X.left) / X.width) * n.length), 0, n.length - 1);
        d !== i &&
          ((i = d),
          (c.textContent = `${n[d][0] ? n[d][0] + '일 전' : '오늘'}: ${A.format(n[d][1])}건`),
          c.classList.add('aan'),
          g());
      };
    (o.addEventListener('pointermove', e),
      o.addEventListener('pointerdown', e),
      o.addEventListener('pointerleave', () => {
        ((i = -1), (c.textContent = r), c.classList.remove('aan'), g());
      }));
  }
  {
    const o = SOG_DATA.ring,
      c = y.querySelector('.bl-tool'),
      n = o.length;
    let h = -1,
      r = -1;
    const i = y.querySelector('.c-ring'),
      g = P(
        i,
        (e, t, X, d, M) => {
          const a = Math.min(t, X) / 2 - 6,
            s = t / 2,
            m = X / 2,
            l = 1.5,
            k = C ? 0 : M / l,
            S = r >= 0 ? r : Math.floor(k) % n;
          (S !== h &&
            ((h = S),
            (c.textContent = o[S]),
            c.classList.remove('in'),
            c.offsetWidth,
            c.classList.add('in')),
            (e.lineCap = 'round'));
          for (let u = 0; u < n; u++) {
            const f = (S - u + n) % n,
              b = f === 0 ? 1 : Math.max(0, 1 - f / 9) * 0.75,
              p = (u / n) * Math.PI * 2 - Math.PI / 2,
              W = w(v(d * 2 - u / n, 0, 1)),
              R = a * (f === 0 ? 0.8 : 0.855 - b * 0.02),
              x = a * (f === 0 ? 1 : 0.97);
            ((e.globalAlpha = W),
              (e.strokeStyle = f === 0 ? '#fff' : `rgba(91,228,255,${0.24 + b * 0.76})`),
              (e.lineWidth = a > 130 ? 6 : 4.5),
              e.beginPath(),
              e.moveTo(s + Math.cos(p) * R, m + Math.sin(p) * R),
              e.lineTo(s + Math.cos(p) * x, m + Math.sin(p) * x),
              e.stroke());
          }
          ((e.globalAlpha = 1),
            (e.lineWidth = 1),
            [0.74, 0.5].forEach((u, f) => {
              ((e.strokeStyle = `rgba(125,243,255,${0.2 - f * 0.08})`),
                e.beginPath(),
                e.arc(s, m, a * u, 0, 7),
                e.stroke());
            }));
        },
        { doorlopend: !0 },
      );
    (i.addEventListener('pointermove', (e) => {
      const t = i.getBoundingClientRect(),
        X =
          Math.atan2(e.clientY - t.top - t.height / 2, e.clientX - t.left - t.width / 2) +
          Math.PI / 2;
      ((r = Math.round(((X / (Math.PI * 2) + 1) % 1) * n) % n), g());
    }),
      i.addEventListener('pointerleave', () => {
        r = -1;
      }));
  }
  {
    const o = [
        '...XXXXX...',
        '..XXXXXXX..',
        '.XXX...XXX.',
        '.XX.....XX.',
        '.XX.....XX.',
        'XXXXXXXXXXX',
        'XXXXXXXXXXX',
        'XXXXX.XXXXX',
        'XXXX...XXXX',
        'XXXXX.XXXXX',
        'XXXXX.XXXXX',
        'XXXXXXXXXXX',
        'XXXXXXXXXXX',
      ],
      c = (n, h) => {
        const r = Math.sin(n * 127.1 + h * 311.7) * 43758.5453;
        return r - Math.floor(r);
      };
    P(
      y.querySelector('.c-slot'),
      (n, h, r, i, g) => {
        const e = Math.max(7, Math.floor(Math.min(r / 24, h / 28))),
          t = 2,
          X = Math.ceil(h / e),
          d = Math.ceil(r / e),
          M = Math.max(0, Math.floor(h / e) - 13),
          a = Math.floor(r / e) - 15,
          s = M + 5.5,
          m = a + 7;
        for (let l = 0; l < d; l++)
          for (let k = 0; k < X; k++) {
            const S = o[l - a]?.[k - M] === 'X',
              u = c(k, l);
            let f;
            if (S) f = w(v(i * 2.2 - u, 0, 1)) * (0.72 + 0.28 * Math.sin(g * 1.6 + u * 6.3));
            else {
              const b = Math.hypot(k - s, l - m),
                p = Math.max(0, 1 - Math.abs(((g * 3.2 + b) % 14) - 7) / 1.6);
              f = u > 0.55 ? (0.05 + p * 0.3 * v(1.25 - b / 22, 0, 1)) * i : 0;
            }
            f <= 0.01 ||
              ((n.fillStyle = S ? `rgba(91,228,255,${f})` : `rgba(125,243,255,${f})`),
              n.fillRect(k * e, l * e, e - t, e - t));
          }
      },
      { doorlopend: !0 },
    );
  }
  {
    const n = SOG_DATA.dots,
      h = n.length;
    P(
      y.querySelector('.c-kev'),
      (r, i, g, e) => {
        let t = Math.sqrt((i * g) / h);
        for (; Math.floor(i / t) * Math.floor(g / t) < h;) t -= 0.02;
        const X = Math.floor(i / t),
          d = h * e,
          M = t * 0.36;
        for (const a of ['0', '1']) {
          ((r.fillStyle = a === '1' ? '#E11D48' : 'rgba(5,10,20,.3)'), r.beginPath());
          for (let s = 0; s < d; s++)
            if (n[s] === a) {
              const m = ((s % X) + 0.5) * t,
                l = (Math.floor(s / X) + 0.5) * t;
              (r.moveTo(m + M, l), r.arc(m, l, M, 0, 7));
            }
          r.fill();
        }
      },
      { duur: 2200 },
    );
  }
})();
