

"use strict";

(function () {
  const canvas = document.getElementById('vortexCanvas');
  const ctx    = canvas.getContext('2d');


  function resizeCanvas() {
    canvas.width  = window.innerWidth;
    canvas.height = window.innerHeight;
  }
  resizeCanvas();
  window.addEventListener('resize', resizeCanvas);


  let active     = false;     // dragging in progress
  let mouseX     = 0;
  let mouseY     = 0;
  let vortexX    = 0;
  let vortexY    = 0;
  let rafId      = null;
  let tick       = 0;
  let particles  = [];
  let trails     = [];        // persistent trail segments

  const PALETTE = [
    { r: 0,   g: 229, b: 255 },  // cyan
    { r: 0,   g: 188, b: 212 },  // teal
    { r: 0,   g: 230, b: 118 },  // green
    { r: 124, g: 77,  b: 255 },  // purple
    { r: 100, g: 210, b: 255 },  // sky blue
    { r: 0,   g: 150, b: 255 },  // ocean blue
  ];

  function randColor(alpha) {
    const c = PALETTE[Math.floor(Math.random() * PALETTE.length)];
    return `rgba(${c.r},${c.g},${c.b},${alpha})`;
  }

  function lerpColor(a, b, t) {
    return {
      r: a.r + (b.r - a.r) * t,
      g: a.g + (b.g - a.g) * t,
      b: a.b + (b.b - a.b) * t,
    };
  }


  class Particle {
    constructor(x, y) {
      this.reset(x, y);
    }

    reset(x, y) {
      // Spawn in a small ring around cursor
      const angle  = Math.random() * Math.PI * 2;
      const radius = 5 + Math.random() * 20;
      this.x    = x + Math.cos(angle) * radius;
      this.y    = y + Math.sin(angle) * radius;

      // Spiral velocity: tangential + small inward pull
      const speed    = 0.8 + Math.random() * 2.5;
      this.vx  = Math.cos(angle + Math.PI / 2) * speed + (Math.random() - 0.5) * 0.5;
      this.vy  = Math.sin(angle + Math.PI / 2) * speed + (Math.random() - 0.5) * 0.5;

      this.life     = 0;
      this.maxLife  = 40 + Math.random() * 50;
      this.size     = 1.5 + Math.random() * 3.5;
      this.colorIdx = Math.floor(Math.random() * PALETTE.length);
      this.nextColorIdx = (this.colorIdx + 1) % PALETTE.length;
      this.spin     = (Math.random() - 0.5) * 0.15;  // rotational offset per frame
      this.orbit    = 12 + Math.random() * 30;        // orbit radius
      this.phase    = Math.random() * Math.PI * 2;
    }

    update() {
      this.life++;

      // Pull toward vortex center with spiral decay
      const dx = vortexX - this.x;
      const dy = vortexY - this.y;
      const dist = Math.sqrt(dx * dx + dy * dy) || 1;

      // Tangential force (creates swirl)
      const tangX = -dy / dist;
      const tangY =  dx / dist;
      const swirlStrength = 0.18 + (50 / (dist + 10)) * 0.3;

      // Inward pull (gentle)
      const inwardStrength = 0.04;

      this.vx += tangX * swirlStrength + (dx / dist) * inwardStrength;
      this.vy += tangY * swirlStrength + (dy / dist) * inwardStrength;

      // Dampen velocity
      this.vx *= 0.94;
      this.vy *= 0.94;

      this.x += this.vx;
      this.y += this.vy;

      // Pulsate size
      this.phase += 0.12;
    }

    draw() {
      const t = this.life / this.maxLife;
      const alpha = t < 0.15
        ? t / 0.15
        : t > 0.7
          ? (1 - t) / 0.3
          : 1.0;

      const c1 = PALETTE[this.colorIdx];
      const c2 = PALETTE[this.nextColorIdx];
      const col = lerpColor(c1, c2, t);

      const pulsedSize = this.size * (1 + 0.3 * Math.sin(this.phase));

      // Glow outer
      const grad = ctx.createRadialGradient(this.x, this.y, 0, this.x, this.y, pulsedSize * 4);
      grad.addColorStop(0, `rgba(${col.r},${col.g},${col.b},${alpha * 0.8})`);
      grad.addColorStop(0.4, `rgba(${col.r},${col.g},${col.b},${alpha * 0.3})`);
      grad.addColorStop(1, `rgba(${col.r},${col.g},${col.b},0)`);

      ctx.globalCompositeOperation = 'lighter';
      ctx.beginPath();
      ctx.arc(this.x, this.y, pulsedSize * 4, 0, Math.PI * 2);
      ctx.fillStyle = grad;
      ctx.fill();

      // Core bright dot
      ctx.beginPath();
      ctx.arc(this.x, this.y, pulsedSize, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${col.r},${col.g},${col.b},${alpha})`;
      ctx.fill();

      ctx.globalCompositeOperation = 'source-over';
    }

    isDead() { return this.life >= this.maxLife; }
  }

  // ── Trail segment ──────────────────────────────────────────
  class TrailSegment {
    constructor(x, y) {
      this.x     = x;
      this.y     = y;
      this.life  = 0;
      this.maxLife = 30 + Math.random() * 20;
      this.size  = 2 + Math.random() * 4;
      this.color = PALETTE[Math.floor(Math.random() * PALETTE.length)];
    }

    update() { this.life++; }

    draw() {
      const t = this.life / this.maxLife;
      const alpha = (1 - t) * 0.6;
      const { r, g, b } = this.color;
      const size = this.size * (1 - t * 0.5);

      ctx.globalCompositeOperation = 'lighter';
      const grad = ctx.createRadialGradient(this.x, this.y, 0, this.x, this.y, size * 3);
      grad.addColorStop(0, `rgba(${r},${g},${b},${alpha})`);
      grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
      ctx.beginPath();
      ctx.arc(this.x, this.y, size * 3, 0, Math.PI * 2);
      ctx.fillStyle = grad;
      ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
    }

    isDead() { return this.life >= this.maxLife; }
  }


  class VortexRing {
    constructor(x, y) {
      this.x     = x; this.y = y;
      this.r     = 5;
      this.maxR  = 55 + Math.random() * 40;
      this.life  = 0;
      this.maxLife = 45;
      this.color = PALETTE[Math.floor(Math.random() * PALETTE.length)];
    }

    update() {
      this.life++;
      this.r = (this.life / this.maxLife) * this.maxR;
    }

    draw() {
      const t = this.life / this.maxLife;
      const alpha = (1 - t) * 0.35;
      const { r, g, b } = this.color;
      ctx.globalCompositeOperation = 'lighter';
      ctx.beginPath();
      ctx.arc(this.x, this.y, this.r, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(${r},${g},${b},${alpha})`;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.globalCompositeOperation = 'source-over';
    }

    isDead() { return this.life >= this.maxLife; }
  }

  let rings = [];

 
  function spawnParticles(x, y, count) {
    for (let i = 0; i < count; i++) {
      particles.push(new Particle(x, y));
    }
  }


  function loop() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    if (!active && particles.length === 0 && trails.length === 0 && rings.length === 0) {
      rafId = null;
      return;
    }

    tick++;

    // Smooth vortex center toward mouse
    vortexX += (mouseX - vortexX) * 0.15;
    vortexY += (mouseY - vortexY) * 0.15;

    if (active) {
      // Spawn new particles every frame
      spawnParticles(vortexX, vortexY, 4);

      // Trail segments at cursor
      trails.push(new TrailSegment(mouseX + (Math.random() - 0.5) * 10,
                                    mouseY + (Math.random() - 0.5) * 10));

      // Occasional ring pulse
      if (tick % 12 === 0) {
        rings.push(new VortexRing(vortexX, vortexY));
      }

      // Spiral arm sparks
      if (tick % 4 === 0) {
        for (let arm = 0; arm < 3; arm++) {
          const armAngle = (tick * 0.08) + (arm * Math.PI * 2 / 3);
          const armR     = 18 + Math.sin(tick * 0.05) * 10;
          const sx = vortexX + Math.cos(armAngle) * armR;
          const sy = vortexY + Math.sin(armAngle) * armR;
          const p = new Particle(sx, sy);
          p.maxLife = 20 + Math.random() * 20;
          particles.push(p);
        }
      }
    }

    // Draw center glow while active
    if (active) {
      const pulse = 0.5 + 0.5 * Math.sin(tick * 0.12);
      const coreR = 15 + pulse * 8;
      const g = ctx.createRadialGradient(vortexX, vortexY, 0, vortexX, vortexY, coreR * 3);
      g.addColorStop(0,   `rgba(0,229,255,${0.4 + pulse * 0.2})`);
      g.addColorStop(0.3, `rgba(0,188,212,${0.15})`);
      g.addColorStop(1,   'rgba(0,229,255,0)');
      ctx.globalCompositeOperation = 'lighter';
      ctx.beginPath();
      ctx.arc(vortexX, vortexY, coreR * 3, 0, Math.PI * 2);
      ctx.fillStyle = g;
      ctx.fill();
      ctx.globalCompositeOperation = 'source-over';
    }

    // Update + draw rings
    for (let i = rings.length - 1; i >= 0; i--) {
      rings[i].update();
      rings[i].draw();
      if (rings[i].isDead()) rings.splice(i, 1);
    }

    // Update + draw trails
    for (let i = trails.length - 1; i >= 0; i--) {
      trails[i].update();
      trails[i].draw();
      if (trails[i].isDead()) trails.splice(i, 1);
    }

    // Update + draw particles
    for (let i = particles.length - 1; i >= 0; i--) {
      particles[i].update();
      particles[i].draw();
      if (particles[i].isDead()) particles.splice(i, 1);
    }

    rafId = requestAnimationFrame(loop);
  }

  function ensureLoop() {
    if (!rafId) {
      rafId = requestAnimationFrame(loop);
    }
  }


  window.startVortex = function (x, y) {
    active  = true;
    mouseX  = x; mouseY  = y;
    vortexX = x; vortexY = y;

    // Burst on start
    spawnParticles(x, y, 20);
    rings.push(new VortexRing(x, y));
    rings.push(new VortexRing(x, y));

    ensureLoop();
  };

  window.updateVortex = function (x, y) {
    mouseX = x;
    mouseY = y;
  };

  window.stopVortex = function () {
    active = false;
    // Explode remaining burst
    spawnParticles(vortexX, vortexY, 30);
    for (let i = 0; i < 4; i++) rings.push(new VortexRing(vortexX, vortexY));
    ensureLoop();
  };

})();
