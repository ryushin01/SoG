// 그리기 전에 정하는 것: 같은 탭에서 다시 오면(새로 고침 제외) 불러오는 화면을 건너뛴다. 본 것을 적어 첫 주소(/)가 다음부터 로그인으로 가게 한다.
(() => {
  try {
    const [entry] = performance.getEntriesByType('navigation');
    if (sessionStorage.getItem('sog-intro-boot') && entry?.type !== 'reload')
      document.documentElement.classList.add('noboot');
    localStorage.setItem('sog-intro-seen', '1');
  } catch {
    // 저장소를 막아 둔 브라우저에서는 늘 처음부터 보여 준다.
  }
  // 그래픽 가속이 없는 PC에서는 셰이더가 1초에 세 장도 그리지 못해 화면이 멈춘다. 그때는 정지 그림으로 보여 준다.
  const gl = document.createElement('canvas').getContext('webgl');
  const info = gl?.getExtension('WEBGL_debug_renderer_info');
  const name = gl ? String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER)) : '';
  window.SOG_GPU = Boolean(gl) && !/swiftshader|llvmpipe|software|basic render/i.test(name);
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
})();
