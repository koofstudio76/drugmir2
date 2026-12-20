/* Local WebGL text particle renderer. No libraries, no remote textures.
   Canvas is purely decorative: the semantic H1 remains accessible. */
(() => {
  'use strict';
  const hero = document.querySelector('.hero--cosmos');
  const title = document.getElementById('duetTitle');
  const canvas = document.getElementById('heroParticles');
  if (!hero || !title || !canvas) return;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  const mask = document.createElement('canvas');
  const ink = mask.getContext('2d', {willReadFrequently:true});
  if (!ink) return;
  const label = title.textContent.trim();
  const font = size => '400 ' + size + 'px ConcertFallback, Georgia, serif';
  let gl, program, buffer, resolution, pointSize, attributes;
  let points = [], vertices = new Float32Array(0), bounds, frameId = 0, lastTime = 0;
  let pointer = {x:-9999,y:-9999,active:false};
  let touch = false, running = false, enabled = false, ratio = 1, lastInput = 0;
  const show = on => hero.classList.toggle('particles-active',on);

  function fitTitle() {
    const max = title.clientWidth;
    if (!max) return;
    ink.font = font(100);
    const measured = ink.measureText(label).width;
    if (measured > 0) title.style.fontSize=Math.min(max*0.99*100/measured,236)+'px';
  }

  function compile(type, source) {
    const shader=gl.createShader(type);
    gl.shaderSource(shader,source); gl.compileShader(shader);
    if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) {
      const error=gl.getShaderInfoLog(shader); gl.deleteShader(shader); throw Error(error);
    }
    return shader;
  }
  function setup() {
    if(reduced.matches) return;
    try {
      gl=canvas.getContext('webgl',{alpha:true,antialias:false,premultipliedAlpha:false,depth:false,stencil:false,powerPreference:'low-power'});
      if(!gl) return;
      const vs=compile(gl.VERTEX_SHADER,`
        attribute vec2 a_position;
        attribute float a_energy;
        attribute float a_tone;
        uniform vec2 u_resolution;
        uniform float u_size;
        varying float v_energy;
        varying float v_tone;
        void main(){
          vec2 pos=a_position/u_resolution;
          gl_Position=vec4(pos.x*2.0-1.0,1.0-pos.y*2.0,0.0,1.0);
          gl_PointSize=u_size*(1.0+a_energy*0.55);
          v_energy=a_energy;
          v_tone=a_tone;
        }`);
      const fs=compile(gl.FRAGMENT_SHADER,`
        precision mediump float;
        varying float v_energy;
        varying float v_tone;
        void main(){
          float rad=length(gl_PointCoord-vec2(0.5));
          float edge=1.0-smoothstep(0.25,0.5,rad);
          vec3 pearl=vec3(1.0,0.98,0.96);
          vec3 scarlet=vec3(1.0,0.09,0.21);
          float accent=step(0.83,v_tone)*v_energy*0.85;
          gl_FragColor=vec4(mix(pearl,scarlet,accent),edge*(0.78+0.22*v_tone));
        }`);
      program=gl.createProgram();gl.attachShader(program,vs);gl.attachShader(program,fs);gl.linkProgram(program);
      if(!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error('Particle shader link failed');
      gl.deleteShader(vs);gl.deleteShader(fs);
      gl.useProgram(program);
      attributes=['a_position','a_energy','a_tone'].map(name=>gl.getAttribLocation(program,name));
      resolution=gl.getUniformLocation(program,'u_resolution');pointSize=gl.getUniformLocation(program,'u_size');
      buffer=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
      gl.enableVertexAttribArray(attributes[0]);gl.vertexAttribPointer(attributes[0],2,gl.FLOAT,false,16,0);
      gl.enableVertexAttribArray(attributes[1]);gl.vertexAttribPointer(attributes[1],1,gl.FLOAT,false,16,8);
      gl.enableVertexAttribArray(attributes[2]);gl.vertexAttribPointer(attributes[2],1,gl.FLOAT,false,16,12);
      gl.disable(gl.DEPTH_TEST);gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
      gl.clearColor(0,0,0,0);
      enabled=true;
      hero.dataset.particles='webgl';
      rebuild();
    } catch (error) {
      enabled=false;hero.dataset.particles='static';
      show(false);
    }
  }

  function rebuild() {
    stop();
    fitTitle();
    if(!enabled || !gl || gl.isContextLost()) return;
    const rect=hero.getBoundingClientRect(), tr=title.getBoundingClientRect();
    const w=hero.clientWidth,h=hero.clientHeight;
    if(!w||!h) return;
    ratio=Math.min(devicePixelRatio||1,1.75);
    canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio);
    gl.viewport(0,0,canvas.width,canvas.height);
    gl.useProgram(program);gl.uniform2f(resolution,w,h);
    bounds={x:tr.left-rect.left,y:tr.top-rect.top,w:tr.width,h:tr.height};
    mask.width=Math.ceil(tr.width);mask.height=Math.ceil(tr.height);
    ink.clearRect(0,0,mask.width,mask.height);
    const size=parseFloat(getComputedStyle(title).fontSize);
    ink.font=font(size); ink.textAlign='center';ink.textBaseline='alphabetic';ink.fillStyle='#fff';
    const metrics=ink.measureText(label);
    const ascent=metrics.fontBoundingBoxAscent||size*.8;
    const descent=metrics.fontBoundingBoxDescent||size*.2;
    const baseline=mask.height/2+(ascent-descent)/2;
    ink.fillText(label,mask.width/2,baseline);
    const data=ink.getImageData(0,0,mask.width,mask.height).data;
    const step=w<650?1.8:Math.max(1.9,Math.min(3.2,w/690));
    points=[];
    for (let y=0;y<mask.height;y+=step) {
      for (let x=0;x<mask.width;x+=step) {
        const px=Math.floor(x),py=Math.floor(y);
        if(data[(py*mask.width+px)*4+3]<115)continue;
        const ox=x+bounds.x,oy=y+bounds.y;
        points.push({ox,oy,x:ox,y:oy,vx:0,vy:0,tone:Math.random()});
      }
    }
    // A compact point buffer is updated only during interaction.
    vertices=new Float32Array(points.length*4);
    gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferData(gl.ARRAY_BUFFER,vertices.byteLength,gl.DYNAMIC_DRAW);
    gl.uniform1f(pointSize,step*ratio*1.35);
    hero.dataset.particleCount=String(points.length);
    gl.clear(gl.COLOR_BUFFER_BIT);
  }
  function stop() {
    if(frameId) cancelAnimationFrame(frameId);
    frameId=0;running=false;lastTime=0;pointer.active=false;
    show(false);
    for(const p of points){p.x=p.ox;p.y=p.oy;p.vx=0;p.vy=0;}
  }
  function start() {
    if(!enabled || reduced.matches || !points.length || running || document.hidden) return;
    running=true;show(true);lastTime=0;
    frameId=requestAnimationFrame(draw);
  }
  function draw(now) {
    if(!enabled || !running || reduced.matches || gl.isContextLost() || document.hidden){stop();return;}
    const dt=lastTime?Math.min(2.2,Math.max(.5,(now-lastTime)/16.667)):1;
    lastTime=now;
    let remaining=0;
    const radius=Math.min(150,Math.max(67,hero.clientWidth*.087));
    const damping=Math.pow(.82,dt);
    for(let i=0;i<points.length;i++){
      const p=points[i];
      let fx=(p.ox-p.x)*.084,fy=(p.oy-p.y)*.084;
      if(pointer.active){
        let dx=p.x-pointer.x,dy=p.y-pointer.y;
        let dist=Math.sqrt(dx*dx+dy*dy);
        if(dist<radius){
          if(dist<.01){dx=1;dy=0;dist=1;}
          const repel=Math.pow(1-dist/radius,1.65)*radius*.22;
          fx+=dx/dist*repel;fy+=dy/dist*repel;
          // Slight sideways elastic ripple, not random permanent drift.
          fx+=dy/dist*repel*.12;fy-=dx/dist*repel*.12;
        }
      }
      p.vx=(p.vx+fx*dt)*damping;p.vy=(p.vy+fy*dt)*damping;
      p.x+=p.vx*dt;p.y+=p.vy*dt;
      const d=Math.hypot(p.x-p.ox,p.y-p.oy);
      remaining=Math.max(remaining,d+Math.hypot(p.vx,p.vy));
      const j=i*4;
      vertices[j]=p.x;vertices[j+1]=p.y;vertices[j+2]=Math.min(1,d/55);vertices[j+3]=p.tone;
    }
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindBuffer(gl.ARRAY_BUFFER,buffer);gl.bufferSubData(gl.ARRAY_BUFFER,0,vertices);
    gl.drawArrays(gl.POINTS,0,points.length);
    if(!pointer.active&&remaining<.7&&now-lastInput>180){stop();gl.clear(gl.COLOR_BUFFER_BIT);return;}
    frameId=requestAnimationFrame(draw);
  }
  function onPointer(e) {
    if(!enabled||!bounds||reduced.matches)return;
    const r=hero.getBoundingClientRect();
    const x=e.clientX-r.left,y=e.clientY-r.top;
    const pad=running?35:6;
    const inside=x>=bounds.x-pad&&x<=bounds.x+bounds.w+pad&&y>=bounds.y-pad&&y<=bounds.y+bounds.h+pad;
    if(inside && (e.pointerType!=='touch'||touch)){
      pointer={x,y,active:true};lastInput=performance.now();start();
    } else release();
  }
  function release(){pointer.active=false;touch=false;lastInput=performance.now();}
  hero.addEventListener('pointermove',onPointer,{passive:true});
  hero.addEventListener('pointerleave',release,{passive:true});
  title.addEventListener('pointerdown',e=>{touch=e.pointerType==='touch';onPointer(e)},{passive:true});
  window.addEventListener('pointerup',release,{passive:true});
  window.addEventListener('pointercancel',release,{passive:true});
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stop();});
  if('IntersectionObserver' in window)new IntersectionObserver(items=>{if(items[0]&&!items[0].isIntersecting)stop()}).observe(hero);
  canvas.addEventListener('webglcontextlost',event=>{event.preventDefault();enabled=false;show(false);stop();hero.dataset.particles='static'});
  canvas.addEventListener('webglcontextrestored',setup);
  let timer=0;
  window.addEventListener('resize',()=>{clearTimeout(timer);timer=setTimeout(rebuild,130)},{passive:true});
  reduced.addEventListener?.('change',()=>{if(reduced.matches){stop()}else if(!enabled){setup()}});
  const ready=()=>{fitTitle();if(!enabled)setup();};
  if(document.fonts?.load) document.fonts.load(font(100),label).then(ready,ready);else ready();
})();
