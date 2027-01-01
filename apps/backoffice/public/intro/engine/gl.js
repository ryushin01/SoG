/* SecureVision(secvision.online, MK Vision Studio)의 화면 코드를 허락받아 가져와 SoG의 자료와 글에 맞게 고쳤습니다. 배경 셰이더입니다. */
(function () {
  const b = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}',
    R = `precision highp float;uniform vec2 uRes;uniform float uTime;uniform vec2 uMouse;uniform float uScroll;
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vnoise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+1.),f.x),f.y);}
float fbm(vec2 p){float v=0.,a=.5;for(int i=0;i<5;i++){v+=a*vnoise(p);p*=2.02;a*=.5;}return v;}
`,
    p = matchMedia('(prefers-reduced-motion: reduce)').matches,
    h = [];
  function w(t, s, c = {}) {
    const e = {
        canvas: t,
        gl: null,
        U: null,
        visible: !1,
        t0: performance.now(),
        mouse: [0, 0],
        target: [0, 0],
        scroll: 0,
        extra: c.uniforms || {},
        scale: c.scale || Math.min(devicePixelRatio, 1.5),
        onFrame: c.onFrame,
        locs: {},
      },
      n = () => {
        const o = // 바탕은 CSS의 정지 그림이 맡는다.
          window.SOG_GPU &&
          e.canvas.getContext('webgl', {
            antialias: !1,
            alpha: !0,
            premultipliedAlpha: !1,
            powerPreference: 'high-performance',
          });
        if (!o) {
          e.canvas.classList.add('nogl');
          return;
        }
        const a = (v, B) => {
            const f = o.createShader(v);
            return (
              o.shaderSource(f, B),
              o.compileShader(f),
              o.getShaderParameter(f, o.COMPILE_STATUS) || console.warn(o.getShaderInfoLog(f)),
              f
            );
          },
          i = o.createProgram();
        (o.attachShader(i, a(o.VERTEX_SHADER, b)),
          o.attachShader(i, a(o.FRAGMENT_SHADER, R + (c.decl || '') + s)),
          o.linkProgram(i),
          o.useProgram(i));
        const q = o.createBuffer();
        (o.bindBuffer(o.ARRAY_BUFFER, q),
          o.bufferData(
            o.ARRAY_BUFFER,
            new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]),
            o.STATIC_DRAW,
          ));
        const y = o.getAttribLocation(i, 'p');
        (o.enableVertexAttribArray(y),
          o.vertexAttribPointer(y, 2, o.FLOAT, !1, 0, 0),
          (e.locs = {}),
          (e.U = (v) => (v in e.locs ? e.locs[v] : (e.locs[v] = o.getUniformLocation(i, v)))),
          (e.gl = o),
          (e.canvas.width = 0),
          l(),
          e.canvas.addEventListener(
            'webglcontextlost',
            (v) => {
              (v.preventDefault(), (e.gl = null));
            },
            { once: !0 },
          ));
      },
      m = () => {
        if (!e.gl) return;
        e.gl.getExtension('WEBGL_lose_context')?.loseContext();
        const o = e.canvas.cloneNode(!1);
        (e.canvas.replaceWith(o),
          (e.canvas = o),
          (e.gl = null),
          r.disconnect(),
          r.observe(o),
          u.disconnect(),
          u.observe(o),
          x.disconnect(),
          x.observe(o));
      },
      l = () => {
        const o = e.canvas.getBoundingClientRect(),
          a = Math.max(2, Math.round(o.width * e.scale)),
          i = Math.max(2, Math.round(o.height * e.scale));
        (e.gl &&
          (e.canvas.width !== a || e.canvas.height !== i) &&
          ((e.canvas.width = a), (e.canvas.height = i), e.gl.viewport(0, 0, a, i)),
          e.moved || ((e.mouse = [a * 0.62, i * 0.55]), (e.target = e.mouse.slice())));
      };
    e.resize = l;
    const r = new ResizeObserver(l);
    r.observe(t);
    const u = new IntersectionObserver(
      (o) => {
        e.visible = o[0].isIntersecting;
      },
      { rootMargin: '120px' },
    );
    u.observe(t);
    const x = new IntersectionObserver(
      (o) => {
        o[0].isIntersecting ? e.gl || n() : m();
      },
      { rootMargin: '100% 0px' },
    );
    return (
      x.observe(t),
      (c.pointerTarget || t.parentElement).addEventListener('pointermove', (o) => {
        const a = e.canvas.getBoundingClientRect();
        ((e.target = [(o.clientX - a.left) * e.scale, (a.height - (o.clientY - a.top)) * e.scale]),
          (e.moved = !0));
      }),
      h.push(e),
      p && (n(), e.gl && g(e, 4)),
      e
    );
  }
  function g(t, s) {
    const { gl: c, U: e, canvas: n } = t;
    if (c) {
      ((t.mouse[0] += (t.target[0] - t.mouse[0]) * 0.08),
        (t.mouse[1] += (t.target[1] - t.mouse[1]) * 0.08),
        c.uniform2f(e('uRes'), n.width, n.height),
        c.uniform1f(e('uTime'), s),
        c.uniform2f(e('uMouse'), t.mouse[0], t.mouse[1]),
        c.uniform1f(e('uScroll'), t.scroll));
      for (const [m, l] of Object.entries(t.extra)) {
        const r = e(m);
        r &&
          (typeof l == 'number'
            ? c.uniform1f(r, l)
            : l.length === 3
              ? c.uniform3fv(r, l)
              : l.length === 2
                ? c.uniform2fv(r, l)
                : l.length % 4 === 0 && c.uniform4fv(r, l));
      }
      (t.onFrame && t.onFrame(t, s), c.drawArrays(c.TRIANGLE_STRIP, 0, 4));
    }
  }
  function d(t) {
    for (const s of h)
      if (s.visible && s.gl) {
        const c = s.canvas.getBoundingClientRect();
        ((s.scroll = 1 - (c.top + c.height) / (innerHeight + c.height)), g(s, (t - s.t0) / 1e3));
      }
    requestAnimationFrame(d);
  }
  p || requestAnimationFrame(d);
  const T = `
  uniform vec4 uRisk[8]; uniform float uCell;
  const float S=4.2;
  float bh(vec2 id){ float h=h21(id*1.37+.5); float tall=step(.9,h21(id+4.2)); float centre=exp(-pow(id.x*.0+mod(id.y,7.)-3.,2.)*.0);
    return 1.6+pow(h,1.8)*8.+tall*(9.+h21(id+2.)*8.); }
  vec2 hw(vec2 id){ return vec2(1.15+.45*h21(id+9.1),1.15+.45*h21(id+3.7)); }
  float sdBox(vec3 p, vec3 b){ vec3 q=abs(p)-b; return length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.); }
  vec3 sky(vec3 rd){
    float y=rd.y;
    vec3 c=mix(vec3(.035,.09,.15),vec3(.008,.018,.04),smoothstep(-.05,.5,y));
    c+=vec3(.15,.55,.75)*exp(-abs(y-.02)*14.)*.55;
    c+=vec3(.55,.45,1.)*exp(-abs(y-.06)*30.)*.08;
    vec2 st=rd.xz/max(rd.y,.05)*30.; c+=vec3(.8,.95,1.)*step(.9985,h21(floor(st)))*smoothstep(.15,.4,y)*.6;
    return c;
  }
  vec3 render(vec2 frag){
    vec2 uv=(frag-uRes*.5)/uRes.y;
    vec2 m=(uMouse/uRes-.5);
    float T=uTime;
    vec3 ro=vec3(T*1.1,9.5+m.y*3.,-8.);
    float yaw=.35+m.x*.35, pitch=-.32-m.y*.12;
    vec3 fw=normalize(vec3(sin(yaw)*cos(pitch),sin(pitch),cos(yaw)*cos(pitch)));
    vec3 rt=normalize(cross(vec3(0,1,0),fw)), up=cross(fw,rt);
    vec3 rd=normalize(fw*1.55+uv.x*rt+uv.y*up);
    float t=.1; vec3 p; vec2 id; float hit=0.; float hb=0.; vec2 h2=vec2(0.);
    for(int i=0;i<72;i++){
      p=ro+rd*t;
      if(p.y<0.){ hit=2.; break; }
      id=floor(p.xz/S); vec2 lp=p.xz-(id+.5)*S;
      hb=bh(id); h2=hw(id);
      float d=sdBox(vec3(lp.x,p.y-hb*.5,lp.y),vec3(h2.x,hb*.5,h2.y));
      vec2 nb=((id+step(0.,rd.xz))*S-p.xz)/rd.xz;
      float edge=min(nb.x,nb.y)+.02;
      if(d<.004){ hit=1.; break; }
      t+=min(d,max(edge,.02)); if(t>140.) break;
      if(p.y>30.&&rd.y>0.) break;
    }
    vec3 col;
    float scanZ=ro.z+mod(T*9.,90.)+6.;
    if(hit==1.){
      vec2 lp=p.xz-(id+.5)*S; vec3 q=vec3(lp.x,p.y-hb*.5,lp.y); vec3 a=abs(q)-vec3(h2.x,hb*.5,h2.y);
      vec3 n= a.y>max(a.x,a.z)-.002 ? vec3(0,1,0) : (a.x>a.z ? vec3(sign(q.x),0,0) : vec3(0,0,sign(q.z)));
      float u= n.x!=0. ? q.z : q.x; float v=p.y;
      float fl=.62, wc=.55;
      vec2 wid=vec2(floor(u/wc),floor(v/fl)); vec2 wf=vec2(fract(u/wc),fract(v/fl));
      float win=step(.16,wf.x)*step(wf.x,.84)*step(.22,wf.y)*step(wf.y,.8)*step(.9,hb-v)*step(.5,v);
      float face=dot(n,vec3(1.,2.,3.));
      vec3 seed=vec3(id*7.,face)+vec3(wid,0.);
      float slot=floor(T*.15+h21(seed.xy+seed.z)*40.);
      float lit=step(.42,h21(seed.xy*1.3+seed.z+slot*.37));
      float band=step(.7,h21(vec2(id.x+wid.y*.1,id.y)));
      vec3 wcol=mix(vec3(.5,.9,1.),vec3(1.,.8,.52),step(.7,h21(seed.xy+2.)));
      wcol=mix(wcol,vec3(.68,.6,1.),step(.88,h21(seed.xy+5.)));
      vec3 wall=vec3(.03,.06,.1)+vec3(.02,.05,.08)*h21(id)+vec3(.0,.02,.03)*(v/hb);
      float sun=max(dot(n,normalize(vec3(-.5,.35,-.6))),0.);
      wall+=vec3(.05,.12,.18)*sun;
      vec3 glass=mix(vec3(.03,.08,.13),sky(reflect(rd,n))*.6,.5);
      col=mix(wall,mix(glass,wcol*(1.2+band*.3),lit),win);
      if(n.y>.5){ col=vec3(.04,.07,.11)+vec3(.0,.03,.05)*h21(floor(p.xz*2.)); float tall=step(13.,hb);
        col+=vec3(1.,.25,.35)*tall*smoothstep(.35,.0,length(lp))*(.5+.5*step(.5,fract(T*.8+h21(id))))*2.; }
      float rim=max(smoothstep(.07,.0,abs(a.x))*step(-.07,a.z)+smoothstep(.07,.0,abs(a.z))*step(-.07,a.x),0.);
      float top=smoothstep(.08,0.,abs(p.y-hb));
      col+=vec3(.35,.85,1.)*(top*.9+rim*.18);
    } else if(hit==2.){
      vec3 gp=ro+rd*(ro.y/max(-rd.y,1e-3)); t=length(gp-ro); p=gp;
      vec2 cell=p.xz/S; vec2 g=abs(fract(cell)-.5);
      col=vec3(.012,.025,.04);
      float street=smoothstep(.06,.0,abs(min(g.x,g.y)-.5)+.0);
      col+=vec3(.05,.2,.28)*smoothstep(.49,.5,max(g.x,g.y))*.7;
      float lane=fract(p.x*.5+T*2.5+h21(vec2(floor(p.z/S),1.))*9.); float car=step(.5,max(g.x,g.y))*0.;
      float zline=smoothstep(.47,.5,g.y); float xline=smoothstep(.47,.5,g.x);
      col+=vec3(1.,.75,.45)*zline*step(.92,fract(p.x*.15-T*1.2+h21(vec2(floor(p.z/S),3.))))*1.4;
      col+=vec3(.5,.9,1.)*xline*step(.93,fract(p.z*.15+T*1.+h21(vec2(floor(p.x/S),5.))))*1.4;
      col+=sky(reflect(rd,vec3(0,1,0)))*.15;
    } else { col=sky(rd); t=150.; }
    float sz=abs(p.z-scanZ);
    col+=vec3(.3,.9,1.)*smoothstep(.6,0.,sz)*step(hit,2.)*step(.5,hit)*1.3;
    col+=vec3(.2,.7,1.)*smoothstep(6.,0.,p.z-scanZ+6.)*step(p.z,scanZ)*step(.5,hit)*.08;
    float fog=1.-exp(-t*.022);
    vec3 fogc=mix(vec3(.04,.12,.18),vec3(.02,.05,.1),smoothstep(0.,.4,rd.y));
    col=mix(col,fogc,fog*.85);
    return col;
  }
  void main(){
    vec2 px=gl_FragCoord.xy;
    vec3 col=render(px);
    for(int i=0;i<8;i++){vec4 R=uRisk[i]; if(R.z<=0.)continue;
      vec2 d2=abs(floor(R.xy)-floor(px)); float d=max(d2.x,d2.y);
      vec3 rc=R.w>.5?vec3(1.,.72,.28):vec3(1.,.27,.4);
      col=mix(col,rc*(.8+.2*sin(uTime*7.+float(i))),R.z*step(d,1.));
      col+=rc*R.z*.25*exp(-length(px-R.xy)/3.);}
    float md=length(px-uMouse), lr=uRes.y*.2;
    col=mix(col,col*1.4+vec3(0.,.03,.05),smoothstep(lr,lr-1.,md)*.8);
    vec2 uv=px/uRes; col*=.75+.25*smoothstep(1.25,.25,length(uv-vec2(.5,.45)));
    gl_FragColor=vec4(pow(col,vec3(.92)),1.);
  }`,
    k = `
  float kast(vec2 p,vec2 b,float r){vec2 d=abs(p)-b+r;return length(max(d,0.))+min(max(d.x,d.y),0.)-r;}
  vec3 eyeImg(vec2 p, vec2 look, float lid){
    vec3 skin=mix(vec3(.66,.87,.96),vec3(.45,.75,.9),smoothstep(-.5,.5,p.y));
    float x=p.x/.6; float open=.27*lid;
    float upper=open*(1.-x*x)*(1.+.12*x), lower=-.22*lid*(1.-x*x)*(1.-.08*x);
    float inside=step(abs(x),1.)*smoothstep(upper+.004,upper-.004,p.y)*smoothstep(lower-.004,lower+.004,p.y);
    vec3 col=skin;
    float plooi=.31*lid*(1.-x*x*.8)*(1.+.12*x)+.02;
    col=mix(col,vec3(.12,.36,.52),smoothstep(.085,0.,abs(p.y-upper-.045))*step(abs(x),1.08)*.55);
    col=mix(col,vec3(.1,.32,.48),smoothstep(.009,0.,abs(p.y-plooi-.035))*smoothstep(1.02,.7,abs(x))*.6);
    col=mix(col,vec3(.2,.5,.66),smoothstep(.05,0.,lower-p.y)*step(p.y,lower)*step(abs(x),1.)*.45);
    vec3 e=mix(vec3(.985,.995,1.),vec3(.5,.7,.83),max(smoothstep(upper-.11,upper,p.y)*.9,smoothstep(.55,1.,abs(x))*.45));
    vec2 q=p-look; float r=length(q), a=atan(q.y,q.x), R=.19, pr=.098;
    float T=mod(uTime,9.), los=smoothstep(5.6,6.1,T)*(1.-smoothstep(7.4,7.6,T)), na=T<7.6?T+1.4:T-7.6;
    float fib=vnoise(vec2(a*34.,r*9.))*.6+vnoise(vec2(a*90.,r*3.))*.4;
    vec3 iris=mix(vec3(.01,.13,.32),vec3(.2,.78,1.),smoothstep(.22,.85,fib)*smoothstep(R*1.02,R*.5,r));
    iris=mix(iris,vec3(.4,.34,.95),smoothstep(R*.72,R*.95,r)*.35);
    iris=mix(iris,vec3(.6,.97,1.),smoothstep(pr+.022,pr,r)*.75);
    float tand=step(.5,fract(a*24./6.2831+uTime*.05))*smoothstep(.007,.004,abs(r-R*.8));
    iris=mix(iris,vec3(.7,.98,1.),tand*.55);
    iris+=vec3(.35,.75,.8)*exp(-pow((r-pr-na*.12)/.012,2.))*smoothstep(.9,.1,na);
    iris*=1.-smoothstep(R*.8,R*.97,r)*.88;
    e=mix(e,iris,smoothstep(R,R-.004,r));
    e=mix(e,vec3(.005,.018,.04),smoothstep(pr,pr-.004,r));
    vec2 k=q-vec2(0.,-.02), b=k-vec2(0.,.03+los*.02);
    float beugel=b.y>0.?abs(length(b)-.027)-.0065:max(abs(abs(b.x)-.027)-.0065,-b.y-.022+(b.x>0.?los*.03:0.));
    float romp=kast(k,vec2(.045,.033),.008), gat=min(length(k-vec2(0.,.007))-.0105,kast(k-vec2(0.,-.008),vec2(.0048,.013),0.));
    vec3 licht=mix(vec3(.36,.9,1.),vec3(1.,.71,.25),los)+smoothstep(.5,0.,na)*.4;
    e+=licht*exp(-max(min(romp,beugel),0.)*38.)*.2*step(r,pr);
    e=mix(e,licht*.8,smoothstep(.003,-.001,beugel));
    e=mix(e,licht,smoothstep(.003,-.001,romp));
    e=mix(e,vec3(.005,.03,.06),smoothstep(.002,-.002,gat));
    e=mix(e,e*.5,smoothstep(.0,.08,p.y-upper+.07)*.9);
    e+=vec3(1.)*smoothstep(.024,.015,length(q-vec2(.085,.088)));
    e+=vec3(1.)*smoothstep(.012,.006,length(q-vec2(-.088,-.085)))*.6;
    col=mix(col,e,inside);
    col=mix(col,vec3(.01,.06,.12),smoothstep(.015,.007,abs(p.y-upper-.004))*step(abs(x),1.02)*.95);
    col=mix(col,vec3(.03,.2,.32),smoothstep(.006,.002,abs(p.y-lower))*step(abs(x),1.)*.7);
    return col;
  }
  void main(){
    vec2 px=gl_FragCoord.xy; float g=max(5.,floor(uRes.y/120.));
    float row=floor(px.y/g);
    float band=fract(uTime*.12); float by=band*uRes.y;
    float glitch=smoothstep(g*6.,0.,abs(px.y-by))*(h21(vec2(row,floor(uTime*8.)))-.5)*g*5.;
    vec2 cell=(floor((px+vec2(glitch,0.))/g)+.5)*g;
    vec2 c=uRes*.5;
    vec2 look=clamp((uMouse-c)/uRes.y,-.6,.6)*vec2(.16,.1);
    float bt=mod(uTime,7.); float lid=1.-smoothstep(.0,.09,.09-abs(bt-6.6))*.95;
    vec3 img=eyeImg((cell-c)/uRes.y,look,lid);
    float L=dot(img,vec3(.3,.55,.15));
    vec2 f=(px+vec2(glitch,0.))-cell;
    float rad=g*(.18+.52*(1.-L)+.22*length(img-vec3(L)));
    float dotm=smoothstep(rad+.8,rad-.8,length(f));
    vec3 bg=vec3(.86,.955,.995);
    vec3 col=mix(bg,img*.92,dotm);
    vec3 fine=eyeImg((px-c)/uRes.y,look,lid);
    col=mix(col,fine,.22);
    col+=vec3(.3,.85,1.)*exp(-length((px-c)/uRes.y-look)*6.)*.18;
    col+=vec3(.3,.85,1.)*smoothstep(g*1.5,0.,abs(px.y-by))*.25;
    gl_FragColor=vec4(col,1.);
  }`,
    C = `
  uniform vec3 uA; uniform vec3 uB; uniform vec3 uC;
  void main(){
    vec2 uv=gl_FragCoord.xy/uRes; vec2 g=vec2(14.,7.);
    vec2 b=floor(uv*g); float t=uTime*.28;
    float n=fbm(uv*vec2(2.2,1.3)+vec2(t,-t*.6));
    float m=fbm(b/g*3.+vec2(-t*.7,t));
    vec3 soft=mix(uA,uB,smoothstep(.3,.75,n)); soft=mix(soft,uC,smoothstep(.55,.85,fbm(uv*1.4-t)));
    vec3 hard=mix(uA,uB,step(.55,m)); hard=mix(hard,uC,step(.7,h21(b+floor(t*2.))));
    float mask=step(.62,vnoise(b*.7+t*1.3));
    vec3 col=mix(soft,hard,mask*.55);
    col*=.55+.6*smoothstep(0.,.9,uv.x)*smoothstep(1.,.2,uv.y);
    gl_FragColor=vec4(col,1.);
  }`,
    z = `
  void main(){
    vec2 p=(gl_FragCoord.xy-uRes*.5)/uRes.y;
    p+=(uMouse/uRes-.5)*vec2(-.04,-.03);
    float d=max(abs(p.x)*.78,abs(p.y)); float z=.12/d;
    float fr=fract(z-uTime*.55); float rings=1.-smoothstep(0.,.0032*.12/(d*d),min(fr,1.-fr));
    float ang=atan(p.y,p.x); float fa=fract(ang/6.2831*24.); float rays=(1.-smoothstep(0.,.0028/d,min(fa,1.-fa)*.2618))*smoothstep(.05,.2,d);
    vec3 base=vec3(.36,.89,1.); vec3 line=vec3(.03,.25,.36);
    float fade=smoothstep(.06,.5,d);
    vec3 col=mix(base,line,clamp(rings*.5+rays*.4,0.,1.)*fade);
    col=mix(col,vec3(.62,.96,1.),smoothstep(.22,.0,d)*.6);
    col*=1.-.15*smoothstep(.4,1.2,length(p));
    gl_FragColor=vec4(col,1.);
  }`,
    F = `
  uniform vec3 uBg; uniform vec3 uLine;
  void main(){
    vec2 uv=gl_FragCoord.xy/uRes; vec2 p=uv*vec2(uRes.x/uRes.y,1.);
    float t=uTime*.06;
    float n=fbm(p*1.7+vec2(t,-t*.7))+.35*fbm(p*3.3-vec2(t*1.3,t));
    float c=abs(fract(n*9.)-.5);
    float line=smoothstep(.05,.0,c-.0)*.9;
    float m=exp(-length(gl_FragCoord.xy-uMouse)/(uRes.y*.25));
    vec3 col=uBg;
    col=mix(col,uLine,line*(.22+.5*m));
    col+=uLine*.05*sin(n*40.+uTime);
    col=mix(col,col*.92,smoothstep(.3,1.1,length(uv-.5)));
    gl_FragColor=vec4(col,1.);
  }`,
    _ = `
  uniform float uK;
  vec2 dir(float r){return r<.32?vec2(1.,0.):r<.5?vec2(0.,1.):r<.68?vec2(0.,-1.):r<.86?vec2(1.,0.):vec2(-1.,0.);}
  void main(){
    float g=(uRes.x/uK<700.?92.:136.)*uK; vec2 o=vec2(mod(uRes.x*.5,g),mod(uRes.y*.5,g)); vec2 px=gl_FragCoord.xy-o;
    vec2 q=abs(fract(px/g)-.5)*g; float R=17.*uK, w=uK;
    vec2 b=q-(g*.5-R); float d=length(max(b,0.))+min(max(b.x,b.y),0.)-R;
    float lijn=smoothstep(w*1.15,0.,abs(d+w*.5));
    vec3 cy=vec3(.36,.89,1.);
    vec3 col=vec3(.02,.04,.08)+cy*.016*(1.-smoothstep(0.,1.,length(gl_FragCoord.xy/uRes-vec2(.5,.6))*1.5));
    float licht=.105+.34*exp(-length(gl_FragCoord.xy-uMouse)/(150.*uK))*step(1.,uMouse.x);
    vec2 n=floor(uRes/g); float gloed=0.;
    for(int k=0;k<6;k++){
      float fk=float(k), T=7.+fk*1.7, e=floor(uTime/T+fk*.37), u=fract(uTime/T+fk*.37)*T/.62;
      vec2 P=floor(vec2(h21(vec2(e,fk+1.7)),h21(vec2(fk+3.1,e)))*(n+1.));
      for(int j=0;j<5;j++){
        float fj=float(j); vec2 Q=P+dir(h21(vec2(e*1.31+fj,fk*2.7+fj)));
        float kop=clamp(u-fj,0.,1.); kop=kop*kop*(3.-2.*kop);
        if(u>fj){
          vec2 a=P*g, v=(Q-P)*g, r=px-a; float s=clamp(dot(r,v)/dot(v,v),0.,kop), af=length(r-v*s);
          float oud=max(0.,u-fj-s); float f=exp(-oud*1.5);
          licht+=1.5*f*exp(-af*af/(R*R*.9)); gloed+=.17*f*exp(-af/(17.*uK));
          float pa=max(0.,u-fj-1.); if(u>fj+1.) gloed+=.62*exp(-pa*2.2)*exp(-length(px-Q*g)/(9.*uK));
          if(u<fj+1.) gloed+=.95*exp(-length(px-(a+v*kop))/(5.*uK));
        }
        P=Q;
      }
    }
    col+=cy*(lijn*min(licht,1.25)+gloed*.8);
    gl_FragColor=vec4(col,1.);
  }`,
    S = `
  void main(){
    vec2 px=gl_FragCoord.xy; float g=18.; vec2 id=floor(px/g); vec2 f=fract(px/g)-.5;
    float dotv=smoothstep(.14,.05,length(f));
    float flick=step(.985,h21(id+floor(uTime*1.6)));
    float risk=step(.996,h21(id*1.3+floor(uTime*.7)));
    float scan=mod(uTime*90.,uRes.y*1.4)-uRes.y*.2; float sd=abs(px.y-(uRes.y-scan));
    float band=exp(-sd/28.);
    vec3 col=vec3(.02,.04,.08);
    col+=vec3(.35,.75,.95)*dotv*(.10+.5*band+.6*flick);
    vec2 sq=abs(f); float box=step(max(sq.x,sq.y),.42);
    col=mix(col,vec3(1.,.3,.43)*(.6+.4*sin(uTime*6.+id.x)),risk*box*.8);
    col+=vec3(.36,.9,1.)*exp(-sd/2.)*.25;
    col*=smoothstep(1.2,.3,length(gl_FragCoord.xy/uRes-.5));
    gl_FragColor=vec4(col,1.);
  }`,
    A = `
  uniform vec3 uBg; uniform vec3 uLine;
  void main(){
    vec2 px=gl_FragCoord.xy; float g=22.; vec2 id=floor(px/g); vec2 f=fract(px/g)-.5;
    vec2 c=uRes*vec2(.5+.3*sin(uTime*.2),.5+.25*cos(uTime*.17));
    float d=length(id*g-c)/uRes.y;
    float w=.5+.5*sin(d*14.-uTime*1.6);
    float m=exp(-length(id*g-uMouse)/(uRes.y*.18));
    float r=.06+.16*w*w+.12*m;
    float dotv=smoothstep(r,r-.06,length(f));
    vec3 col=mix(uBg,uLine,dotv*(.10+.16*w+.22*m));
    gl_FragColor=vec4(col,1.);
  }`;
  window.GL = {
    mount: w,
    CITY: T,
    IRIS: k,
    BLOCKS: C,
    TUNNEL: z,
    WAVES: F,
    GRID: _,
    SCANGRID: S,
    DOTS: A,
    reduce: p,
  };
  const L = `
  uniform vec3 uBg; uniform vec3 uLine;
  void main(){
    vec2 px=gl_FragCoord.xy; float g=max(40.,uRes.y/12.); vec2 id=floor(px/g);
    float t=uTime*.05;
    float n=fbm(id*.11+vec2(t,-t*.7))*.8+fbm(id*.05-vec2(t*.5,t*.2))*.5;
    float lv=floor(n*4.)/4.;
    vec3 col=mix(uBg*.9,min(uBg*1.07,vec3(1.)),lv);
    vec2 uv=px/uRes; col=mix(col,min(uBg*1.1,vec3(1.)),exp(-length((uv-vec2(.5,.35))*vec2(1.6,2.2)))*.35);
    float m=exp(-length(px-uMouse)/(uRes.y*.3)); col=mix(col,min(col*1.06,vec3(1.)),m);
    gl_FragColor=vec4(col,1.);
  }`;
  ((window.GL.PIXELS = L),
    (window.GL.NEVEL = `
  uniform vec3 uA; uniform vec3 uB; uniform vec3 uC;
  void main(){
    vec2 uv=gl_FragCoord.xy/uRes, p=uv*vec2(1.25,1.2)*vec2(max(1.,uRes.x/uRes.y*.75),1.)+vec2(.35,.2); float t=uTime*.055;
    vec2 w=vec2(vnoise(p*1.1+vec2(t,-t)),vnoise(p*1.2+vec2(-t*.8,t*1.1)+7.));
    float a=vnoise(p*vec2(1.5,.95)+w*1.9+vec2(t*.9,0.)), b=vnoise(p*1.7-w*1.5+vec2(3.,-t*1.2));
    vec3 teal=mix(vec3(.05,.34,.45),uB,.32), col=vec3(.018,.036,.07);
    col+=teal*smoothstep(.42,.95,a)*.95; col+=mix(teal,uC,.5)*smoothstep(.58,1.,b)*.42;
    col*=smoothstep(1.02,.62,uv.y+.16*w.x)*smoothstep(0.,.28,uv.y)+.1;
    col+=vec3(.3,.8,.95)*.07*exp(-length(gl_FragCoord.xy-uMouse)/(uRes.y*.28));
    gl_FragColor=vec4(col+(h21(gl_FragCoord.xy)-.5)*.012,1.);
  }`));
})();
