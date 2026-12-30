// Neon Drift — an endless neon-highway dodger.
// One scene runs the menu, the run, pause and the game-over screen so the
// generated art, HUD and overlays stay ready and transitions are instant.

import { registerIcons } from '../icons.js';
import { haptic } from '../haptics.js';
import { createGameTextures } from '../art.js';

const C = {
  bgTop: 0x060818,
  cyan: 0x35f2ff,
  magenta: 0xff3bd4,
  orange: 0xff8a3d,
  white: 0xf4f8ff,
  muted: 0x8f9dd4,
  dark: 0x06101f,
  cyanCss: '#35f2ff',
  magentaCss: '#ff3bd4',
  whiteCss: '#f4f8ff',
  mutedCss: '#8f9dd4',
  darkCss: '#06101f'
};

const FONT = '"Avenir Next", "Segoe UI", system-ui, sans-serif';
const DISPLAY = '"Arial Black", "Avenir Next", "Segoe UI", system-ui, sans-serif';
const BEST_KEY = 'neon-drift-best';

function padScore(value) {
  return String(Math.max(0, Math.floor(value))).padStart(4, '0');
}

function displayStyle(color, glow, size = 64) {
  return {
    fontFamily: DISPLAY,
    fontSize: `${size}px`,
    fontStyle: 'bold',
    color,
    align: 'center',
    shadow: { offsetX: 0, offsetY: 0, color: glow, blur: 18, fill: true, stroke: false }
  };
}

export class BootScene extends Phaser.Scene {
  constructor() {
    super('Boot');
  }

  preload() {
    registerIcons(this, ['chevron-left', 'chevron-right', 'pause']);
  }

  create() {
    this.cameras.main.setBackgroundColor(C.bgTop);
    createGameTextures(this);

    this.isCoarse = window.matchMedia('(any-pointer: coarse)').matches;
    this.best = this.loadBest();
    this.state = 'menu';
    this.held = { left: new Set(), right: new Set() };

    this.score = 0;
    this.bonus = 0;
    this.distance = 0;
    this.speed = 0;
    this.elapsed = 0;
    this.scroll = 0;
    this.spawnTimer = 0;
    this.orbTimer = 0;
    this.lastSpawnX = -9999;
    this.displayedScore = -1;
    this.isNewBest = false;
    this.pauseTapGuard = 0;
    this.carScale = 0.86;
    this.baseSpeed = 235;
    this.maxExtra = 280;

    // Decorative stars and side-streaks are generated once and repositioned
    // whenever the canvas changes shape.
    this.stars = Array.from({ length: 46 }, () => ({
      x: Math.random(),
      y: Math.random(),
      r: Phaser.Math.FloatBetween(0.8, 2.0),
      alpha: Phaser.Math.FloatBetween(0.18, 0.62),
      color: Math.random() < 0.6 ? C.cyan : Math.random() < 0.5 ? C.magenta : C.white
    }));
    this.streaks = Array.from({ length: 26 }, () => ({
      side: Math.random() < 0.5 ? -1 : 1,
      off: Phaser.Math.FloatBetween(0.04, 0.94),
      start: Phaser.Math.FloatBetween(0, 900),
      len: Phaser.Math.FloatBetween(18, 62),
      factor: Phaser.Math.FloatBetween(0.55, 1.15),
      alpha: Phaser.Math.FloatBetween(0.12, 0.34),
      color: Math.random() < 0.5 ? C.cyan : C.magenta
    }));

    this.bgGfx = this.add.graphics().setDepth(0);
    this.trackGfx = this.add.graphics().setDepth(1);
    this.trailGfx = this.add.graphics().setDepth(5);
    this.bandGfx = this.add.graphics().setDepth(20);
    this.dimGfx = this.add.graphics().setDepth(30);

    // The player is created once and parked until a run begins.
    this.player = this.physics.add.image(0, 0, 'car-player').setDepth(6);
    this.player.setVisible(false);
    this.player.body.setAllowGravity(false);
    this.player.body.setSize(34, 68, true);

    this.obstacles = this.physics.add.group({ allowGravity: false, immovable: true });
    this.orbs = this.physics.add.group({ allowGravity: false });

    this.physics.add.overlap(this.player, this.obstacles, () => this.crash(), null, this);
    this.physics.add.overlap(this.player, this.orbs, (_player, orb) => this.collectOrb(orb), null, this);

    this.createHud();
    this.createControls();
    this.createPauseButton();
    this.createOverlays();
    this.bindInput();

    this.scale.on('resize', this.layout, this);
    this.layout(this.scale.gameSize);
    this.showMenu();
  }

  // ---------------------------------------------------------------- storage

  loadBest() {
    try {
      return Number(window.localStorage.getItem(BEST_KEY)) || 0;
    } catch (_error) {
      return 0;
    }
  }

  saveBest() {
    try {
      window.localStorage.setItem(BEST_KEY, String(this.best));
    } catch (_error) {
      // Storage can be unavailable in private contexts; the run still works.
    }
  }

  // -------------------------------------------------------------------- HUD

  createHud() {
    this.scoreLabel = this.add
      .text(0, 0, 'SCORE', {
        fontFamily: FONT,
        fontSize: '11px',
        fontStyle: 'bold',
        color: C.mutedCss,
        letterSpacing: 2
      })
      .setDepth(12)
      .setOrigin(0, 0);

    this.scoreValue = this.add
      .text(0, 0, '0000', {
        fontFamily: DISPLAY,
        fontSize: '30px',
        fontStyle: 'bold',
        color: C.whiteCss
      })
      .setDepth(12)
      .setOrigin(0, 0);

    this.bestLabel = this.add
      .text(0, 0, 'BEST', {
        fontFamily: FONT,
        fontSize: '11px',
        fontStyle: 'bold',
        color: C.mutedCss,
        letterSpacing: 2
      })
      .setDepth(12)
      .setOrigin(1, 0);

    this.bestValue = this.add
      .text(0, 0, padScore(this.best), {
        fontFamily: DISPLAY,
        fontSize: '22px',
        fontStyle: 'bold',
        color: C.cyanCss
      })
      .setDepth(12)
      .setOrigin(1, 0);

    this.hudObjects = [this.scoreLabel, this.scoreValue, this.bestLabel, this.bestValue];
  }

  hudVisible(visible) {
    for (const object of this.hudObjects) object.setVisible(visible);
  }

  // --------------------------------------------------------------- controls

  createControls() {
    this.controls = {};

    for (const side of ['left', 'right']) {
      const gfx = this.add.graphics().setDepth(22).setVisible(false);
      const icon = this.add
        .image(0, 0, side === 'left' ? 'icon-chevron-left' : 'icon-chevron-right')
        .setDepth(23)
        .setVisible(false);

      const zone = this.add
        .zone(0, 0, 120, 120)
        .setOrigin(0.5)
        .setDepth(24)
        .setInteractive(new Phaser.Geom.Circle(60, 60, 60), Phaser.Geom.Circle.Contains);
      zone.input.enabled = false;
      zone.setVisible(false);

      this.controls[side] = { gfx, icon, zone, color: side === 'left' ? C.cyan : C.magenta };
      this.bindControl(side);
    }

    this.input.on('pointerup', (pointer) => {
      this.held.left.delete(pointer.id);
      this.held.right.delete(pointer.id);
      this.syncControlVisuals();
    });
    this.input.on('gameout', () => this.clearHeld());
  }

  bindControl(side) {
    const control = this.controls[side];
    const set = this.held[side];

    const press = (pointer) => {
      if (this.state !== 'playing') return;
      set.add(pointer.id);
      this.syncControlVisuals();
    };

    const release = (pointer) => {
      set.delete(pointer.id);
      this.syncControlVisuals();
    };

    control.zone.on('pointerdown', press);
    control.zone.on('pointerup', release);
    control.zone.on('pointerout', release);
    control.zone.on('pointerover', (pointer) => {
      if (pointer.isDown) press(pointer);
    });
  }

  clearHeld() {
    this.held.left.clear();
    this.held.right.clear();
    this.syncControlVisuals();
  }

  syncControlVisuals() {
    if (!this.controls) return;
    for (const side of ['left', 'right']) {
      const control = this.controls[side];
      if (!control) continue;
      const active = this.held[side].size > 0;
      const base = control.icon.getData('baseScale') || control.icon.scaleX;
      control.gfx.setScale(active ? 0.93 : 1);
      control.icon.setScale(base * (active ? 0.93 : 1));
    }
  }

  setControlsEnabled(enabled) {
    if (!this.isCoarse) return;
    for (const side of ['left', 'right']) {
      const control = this.controls[side];
      control.gfx.setVisible(enabled);
      control.icon.setVisible(enabled);
      control.zone.setVisible(enabled);
      if (control.zone.input) control.zone.input.enabled = enabled;
    }
  }

  createPauseButton() {
    this.pauseButtonGfx = this.add.graphics().setDepth(11).setVisible(false);
    this.pauseButtonIcon = this.add.image(0, 0, 'icon-pause').setDepth(12).setVisible(false);
    this.pauseButtonZone = this.add.zone(0, 0, 64, 64).setOrigin(0.5).setDepth(13).setInteractive();
    this.pauseButtonZone.input.enabled = false;
    this.pauseButtonZone.setVisible(false);
    this.pauseButtonZone.on('pointerdown', () => {
      if (this.state === 'playing') this.pauseGame();
    });
  }

  setPauseButtonVisible(visible) {
    this.pauseButtonGfx.setVisible(visible);
    this.pauseButtonIcon.setVisible(visible);
    this.pauseButtonZone.setVisible(visible);
    if (this.pauseButtonZone.input) this.pauseButtonZone.input.enabled = visible;
  }

  // -------------------------------------------------------------- overlays

  createOverlays() {
    this.startPill = this.add.graphics().setDepth(31);
    this.overPill = this.add.graphics().setDepth(31);
    this.pausePill = this.add.graphics().setDepth(31);

    this.titleA = this.add
      .text(0, 0, 'NEON', displayStyle(C.cyanCss, C.cyanCss, 68))
      .setOrigin(0.5)
      .setDepth(32);
    this.titleB = this.add
      .text(0, 0, 'DRIFT', displayStyle(C.magentaCss, C.magentaCss, 68))
      .setOrigin(0.5)
      .setDepth(32);
    this.tagline = this.add
      .text(0, 0, 'DODGE TRAFFIC  ·  GRAB SPARKS', {
        fontFamily: FONT,
        fontSize: '13px',
        fontStyle: 'bold',
        color: C.mutedCss,
        letterSpacing: 2
      })
      .setOrigin(0.5)
      .setDepth(32);

    this.startHint = this.add
      .text(0, 0, 'PRESS SPACE TO START', {
        fontFamily: FONT,
        fontSize: '16px',
        fontStyle: 'bold',
        color: C.darkCss
      })
      .setOrigin(0.5)
      .setDepth(32);
    this.menuGuide = this.add
      .text(0, 0, '', {
        fontFamily: FONT,
        fontSize: '11px',
        fontStyle: 'bold',
        color: C.mutedCss,
        letterSpacing: 1
      })
      .setOrigin(0.5)
      .setDepth(32);

    this.overTitle = this.add
      .text(0, 0, 'WRECKED', displayStyle(C.magentaCss, C.magentaCss, 58))
      .setOrigin(0.5)
      .setDepth(32);
    this.overScore = this.add
      .text(0, 0, 'SCORE 0000', {
        fontFamily: DISPLAY,
        fontSize: '34px',
        fontStyle: 'bold',
        color: C.whiteCss
      })
      .setOrigin(0.5)
      .setDepth(32);
    this.overBest = this.add
      .text(0, 0, 'BEST 0000', {
        fontFamily: FONT,
        fontSize: '15px',
        fontStyle: 'bold',
        color: C.cyanCss,
        letterSpacing: 2
      })
      .setOrigin(0.5)
      .setDepth(32);
    this.overNew = this.add
      .text(0, 0, 'NEW BEST', {
        fontFamily: FONT,
        fontSize: '12px',
        fontStyle: 'bold',
        color: C.magentaCss,
        letterSpacing: 2
      })
      .setOrigin(0.5)
      .setDepth(32);
    this.overHint = this.add
      .text(0, 0, 'PRESS SPACE TO RETRY', {
        fontFamily: FONT,
        fontSize: '16px',
        fontStyle: 'bold',
        color: C.darkCss
      })
      .setOrigin(0.5)
      .setDepth(32);
    this.overGuide = this.add
      .text(0, 0, 'HOW FAR CAN YOU DRIFT?', {
        fontFamily: FONT,
        fontSize: '11px',
        fontStyle: 'bold',
        color: C.mutedCss,
        letterSpacing: 1
      })
      .setOrigin(0.5)
      .setDepth(32);

    this.pauseTitle = this.add
      .text(0, 0, 'PAUSED', displayStyle(C.cyanCss, C.cyanCss, 56))
      .setOrigin(0.5)
      .setDepth(32);
    this.pauseHint = this.add
      .text(0, 0, 'PRESS P TO RESUME', {
        fontFamily: FONT,
        fontSize: '16px',
        fontStyle: 'bold',
        color: C.darkCss
      })
      .setOrigin(0.5)
      .setDepth(32);
    this.pauseSub = this.add
      .text(0, 0, 'THE HIGHWAY WAITS', {
        fontFamily: FONT,
        fontSize: '11px',
        fontStyle: 'bold',
        color: C.mutedCss,
        letterSpacing: 2
      })
      .setOrigin(0.5)
      .setDepth(32);

    this.overlayObjects = [
      this.titleA,
      this.titleB,
      this.tagline,
      this.startHint,
      this.menuGuide,
      this.startPill,
      this.overTitle,
      this.overScore,
      this.overBest,
      this.overNew,
      this.overHint,
      this.overGuide,
      this.overPill,
      this.pauseTitle,
      this.pauseHint,
      this.pauseSub,
      this.pausePill
    ];
    for (const object of this.overlayObjects) object.setVisible(false);

    this.tweens.add({
      targets: this.startHint,
      alpha: 0.62,
      duration: 760,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut'
    });
  }

  drawDim(alpha) {
    this.dimGfx.clear();
    this.dimGfx.fillStyle(0x03050f, alpha);
    this.dimGfx.fillRect(0, 0, this.view.width, this.view.height);
  }

  hideAllOverlays() {
    this.dimGfx.clear();
    for (const object of this.overlayObjects) object.setVisible(false);
  }

  drawPill(gfx, x, y, textObject, fillColor, glowColor) {
    const w = Math.max(210, textObject.width + 56);
    const h = textObject.height + 24;
    gfx.clear();
    gfx.fillStyle(glowColor, 0.16);
    gfx.fillRoundedRect(x - w / 2 - 7, y - h / 2 - 7, w + 14, h + 14, (h + 14) / 2);
    gfx.fillStyle(fillColor, 1);
    gfx.fillRoundedRect(x - w / 2, y - h / 2, w, h, h / 2);
    gfx.lineStyle(1.5, 0xffffff, 0.46);
    gfx.lineBetween(x - w / 2 + 24, y - h / 2 + 4, x + w / 2 - 24, y - h / 2 + 4);
  }

  showMenu() {
    this.state = 'menu';
    this.clearHeld();
    this.player.setVisible(false);
    this.hideAllOverlays();
    this.drawDim(0.62);
    this.hudVisible(false);
    this.setControlsEnabled(false);

    for (const object of [this.titleA, this.titleB, this.tagline, this.startHint, this.menuGuide, this.startPill]) {
      object.setVisible(true);
    }
  }

  showPause() {
    this.hideAllOverlays();
    this.drawDim(0.7);
    this.hudVisible(true);
    for (const object of [this.pauseTitle, this.pauseHint, this.pauseSub, this.pausePill]) {
      object.setVisible(true);
    }
  }

  showOver() {
    this.hideAllOverlays();
    this.drawDim(0.74);
    this.hudVisible(false);

    this.overScore.setText(`SCORE ${padScore(this.score)}`);
    this.overBest.setText(`BEST ${padScore(this.best)}`);
    this.overNew.setVisible(this.isNewBest);
    for (const object of [this.overTitle, this.overScore, this.overBest, this.overHint, this.overGuide, this.overPill]) {
      object.setVisible(true);
    }
  }

  // ----------------------------------------------------------------- input

  bindInput() {
    this.cursors = this.input.keyboard.createCursorKeys();
    this.keys = this.input.keyboard.addKeys('W,A,S,D,P,R');

    this.input.keyboard.addCapture('SPACE,UP,DOWN,LEFT,RIGHT');
    this.input.keyboard.on('keydown-SPACE', (event) => {
      if (event && event.preventDefault) event.preventDefault();
      this.primaryAction();
    });
    this.input.keyboard.on('keydown-ENTER', () => this.primaryAction());
    this.input.keyboard.on('keydown-R', () => {
      if (this.state === 'over') this.startGame();
    });
    this.input.keyboard.on('keydown-P', () => this.togglePause());
    this.input.keyboard.on('keydown-ESC', () => this.togglePause());

    this.input.on('pointerdown', () => this.primaryAction());
  }

  primaryAction() {
    if (this.state === 'menu' || this.state === 'over') {
      this.startGame();
    } else if (this.state === 'paused' && this.time.now >= this.pauseTapGuard) {
      this.resumeGame();
    }
  }

  togglePause() {
    if (this.state === 'playing') this.pauseGame();
    else if (this.state === 'paused') this.resumeGame();
  }

  pauseGame() {
    if (this.state !== 'playing') return;
    this.state = 'paused';
    this.pauseTapGuard = this.time.now + 250;
    this.physics.pause();
    this.clearHeld();
    this.setControlsEnabled(false);
    this.setPauseButtonVisible(false);
    this.showPause();
    haptic('tick');
  }

  resumeGame() {
    if (this.state !== 'paused') return;
    this.state = 'playing';
    this.physics.resume();
    this.hideAllOverlays();
    this.hudVisible(true);
    this.setControlsEnabled(true);
    this.setPauseButtonVisible(true);
    haptic('tick');
  }

  // ------------------------------------------------------------------ flow

  playerY() {
    const v = this.view;
    return v.playBottom - Phaser.Math.Clamp(v.playBottom * 0.17, 84, 122);
  }

  startGame() {
    if (!this.view) return;

    this.tweens.killTweensOf(this.player);
    this.hideAllOverlays();
    for (const child of [...this.obstacles.getChildren()]) child.destroy();
    for (const child of [...this.orbs.getChildren()]) child.destroy();

    this.physics.resume();
    this.state = 'playing';

    const v = this.view;
    this.score = 0;
    this.bonus = 0;
    this.distance = 0;
    this.elapsed = 0;
    this.speed = this.baseSpeed;
    this.spawnTimer = 420;
    this.orbTimer = 1050;
    this.lastSpawnX = -9999;
    this.displayedScore = 0;
    this.isNewBest = false;
    this.scoreValue.setText('0000');
    this.bestValue.setText(padScore(this.best));
    this.clearHeld();

    this.player.setVisible(true);
    this.player.setAlpha(1);
    this.player.clearTint();
    this.player.setAngle(0);
    this.player.setScale(this.carScale);
    this.player.body.setSize(34, 68, true);
    this.player.body.enable = true;
    this.player.body.reset(v.centerX, this.playerY());

    this.hudVisible(true);
    this.setControlsEnabled(true);
    this.setPauseButtonVisible(true);
    this.trailGfx.clear();
    haptic('start');
  }

  crash() {
    if (this.state !== 'playing') return;
    this.state = 'over';
    this.clearHeld();
    this.setControlsEnabled(false);
    this.setPauseButtonVisible(false);
    this.physics.pause();

    haptic('crash');
    this.cameras.main.shake(320, 0.014);
    this.cameras.main.flash(110, 255, 60, 120, false);

    this.tweens.killTweensOf(this.player);
    this.player.body.stop();
    this.player.setTint(0xff7a9a);
    this.tweens.add({
      targets: this.player,
      scaleX: this.carScale * 1.42,
      scaleY: this.carScale * 1.42,
      angle: this.player.angle + 24,
      alpha: 0,
      duration: 420,
      ease: 'Cubic.easeOut'
    });

    this.isNewBest = this.score > this.best;
    if (this.isNewBest) {
      this.best = this.score;
      this.saveBest();
    }

    this.showOver();
  }

  // --------------------------------------------------------------- spawning

  spawnObstacle() {
    const v = this.view;
    const r = Math.random();
    let key;
    let halfWidth;

    if (r < 0.26) {
      key = 'barrier';
      halfWidth = 52 * this.carScale;
    } else if (r < 0.63) {
      key = 'car-traffic-orange';
      halfWidth = 30 * this.carScale;
    } else {
      key = 'car-traffic-pink';
      halfWidth = 30 * this.carScale;
    }

    const pad = 14;
    const minX = v.trackLeft + halfWidth + pad;
    const maxX = v.trackRight - halfWidth - pad;
    const span = v.trackW * 0.3;
    let x = Phaser.Math.Between(Math.ceil(minX), Math.floor(maxX));

    // Keep consecutive spawns from lining up into an unavoidable wall.
    if (Math.abs(x - this.lastSpawnX) < v.trackW * 0.28) {
      const push = x > this.lastSpawnX ? 1 : -1;
      x = Phaser.Math.Clamp(x + push * span, minX, maxX);
    }
    this.lastSpawnX = x;

    const enemy = this.obstacles.create(x, -74, key);
    enemy.setScale(this.carScale);
    enemy.setDepth(3);
    enemy.body.setAllowGravity(false);
    enemy.body.setImmovable(true);

    if (key === 'barrier') {
      enemy.body.setSize(92, 34, true);
      enemy.setData('halfWidth', 46 * this.carScale);
    } else {
      enemy.body.setSize(34, 68, true);
      enemy.setFlipY(true); // oncoming traffic faces down toward the player
      enemy.setData('halfWidth', 17 * this.carScale);
    }

    enemy.setData('passed', false);
    enemy.body.velocity.y = this.speed;
  }

  spawnOrb() {
    const v = this.view;
    const margin = 20 + 24 * this.carScale;
    const x = Phaser.Math.Between(
      Math.ceil(v.trackLeft + margin),
      Math.floor(v.trackRight - margin)
    );

    const orb = this.orbs.create(x, -52, 'spark');
    orb.setScale(this.carScale * 0.9);
    orb.setDepth(4);
    orb.body.setAllowGravity(false);
    orb.body.setCircle(11, 11, 11);
    orb.setAngularVelocity(120);
    orb.body.velocity.y = this.speed * 0.95;
  }

  collectOrb(orb) {
    if (this.state !== 'playing' || !orb.active) return;
    const x = orb.x;
    const y = orb.y;
    orb.destroy();

    this.bonus += 50;
    haptic('spark');
    this.cameras.main.flash(70, 40, 190, 220, false);
    this.showFloat(x, y, '+50', C.cyanCss);

    this.tweens.killTweensOf(this.player);
    this.player.setScale(this.carScale);
    this.tweens.add({
      targets: this.player,
      scaleX: this.carScale * 1.1,
      scaleY: this.carScale * 1.1,
      duration: 85,
      yoyo: true,
      ease: 'Sine.easeOut',
      onComplete: () => {
        if (this.state === 'playing') this.player.setScale(this.carScale);
      }
    });
  }

  showFloat(x, y, message, color) {
    const label = this.add
      .text(x, Math.max(42, y), message, {
        fontFamily: FONT,
        fontSize: '14px',
        fontStyle: 'bold',
        color
      })
      .setOrigin(0.5)
      .setDepth(15);

    this.tweens.add({
      targets: label,
      y: label.y - 44,
      alpha: 0,
      duration: 680,
      ease: 'Cubic.easeOut',
      onComplete: () => label.destroy()
    });
  }

  // ---------------------------------------------------------------- drawing

  drawBackdrop() {
    const v = this.view;
    const g = this.bgGfx;
    g.clear();

    g.fillGradientStyle(0x060818, 0x060818, 0x1a0a34, 0x0a0618, 1, 1, 1, 1);
    g.fillRect(0, 0, v.width, v.height);

    for (const star of this.stars) {
      g.fillStyle(star.color, star.alpha);
      g.fillCircle(star.x * v.width, star.y * v.height, star.r);
    }
  }

  drawTrack() {
    const v = this.view;
    if (!v) return;
    const g = this.trackGfx;
    g.clear();

    // Road slab fades from midnight blue at the horizon to violet near the car.
    g.fillGradientStyle(0x0a102b, 0x0a102b, 0x1b1038, 0x1b1038, 0.96, 0.96, 0.9, 0.9);
    g.fillRect(v.trackLeft, 0, v.trackW, v.playBottom);

    // Shoulders.
    g.fillStyle(C.cyan, 0.07);
    g.fillRect(v.trackLeft, 0, 6, v.playBottom);
    g.fillStyle(C.magenta, 0.07);
    g.fillRect(v.trackRight - 6, 0, 6, v.playBottom);

    // Lane dashes.
    const dashLen = 36;
    const gap = 54;
    const span = dashLen + gap;
    const offset = this.scroll % span;
    g.lineStyle(4, 0xc8d8ff, 0.16);
    for (const lane of [1 / 3, 2 / 3]) {
      const lx = v.trackLeft + v.trackW * lane;
      for (let y = -span + offset; y < v.playBottom; y += span) {
        g.lineBetween(lx, y, lx, y + dashLen);
      }
    }

    // Neon rails: a wide faint glow, a medium rim, then the crisp line.
    for (const rail of [
      { x: v.trackLeft, color: C.cyan },
      { x: v.trackRight, color: C.magenta }
    ]) {
      g.lineStyle(16, rail.color, 0.055);
      g.lineBetween(rail.x, 0, rail.x, v.playBottom);
      g.lineStyle(5, rail.color, 0.22);
      g.lineBetween(rail.x, 0, rail.x, v.playBottom);
      g.lineStyle(2.5, rail.color, 0.95);
      g.lineBetween(rail.x, 0, rail.x, v.playBottom);
    }

    // Speed streaks in the dark space beside the road.
    const leftSpace = v.trackLeft;
    const rightSpace = v.width - v.trackRight;
    for (const streak of this.streaks) {
      const space = streak.side < 0 ? leftSpace : rightSpace;
      if (space < 22) continue;
      const x =
        streak.side < 0
          ? v.trackLeft - 10 - streak.off * (space - 16)
          : v.trackRight + 10 + streak.off * (space - 16);
      const y = ((streak.start + this.scroll * streak.factor) % (v.playBottom + 140)) - 70;
      g.lineStyle(2, streak.color, streak.alpha);
      g.lineBetween(x, y, x, y + streak.len);
    }
  }

  drawTrail() {
    const g = this.trailGfx;
    g.clear();
    if (this.state !== 'playing' || !this.player.visible) return;

    const p = this.player;
    const wobble = 2 + Math.sin(this.time.now * 0.02) * 1.4;
    g.lineStyle(5, C.cyan, 0.36);
    g.lineBetween(p.x - 13, p.y + 44, p.x - 15, p.y + 68 + wobble);
    g.lineStyle(4, C.magenta, 0.35);
    g.lineBetween(p.x + 13, p.y + 44, p.x + 15, p.y + 68 + wobble);
  }

  // ---------------------------------------------------------------- layout

  layout(gameSize) {
    const width = gameSize.width;
    const height = gameSize.height;
    this.cameras.resize(width, height);

    const bandH = this.isCoarse ? Phaser.Math.Clamp(height * 0.18, 104, 150) : 0;
    const playBottom = height - bandH;
    const trackW = Math.min(width * 0.82, Math.max(280, playBottom * 1.15), 540);
    const centerX = width / 2;

    this.view = {
      width,
      height,
      bandH,
      playBottom,
      centerX,
      trackW,
      trackLeft: centerX - trackW / 2,
      trackRight: centerX + trackW / 2
    };

    this.carScale = Phaser.Math.Clamp(trackW / 360, 0.62, 0.88);
    this.maxExtra = Phaser.Math.Clamp(playBottom * 0.55, 160, 300);
    this.playerMinX = this.view.trackLeft + 24 + 36 * this.carScale;
    this.playerMaxX = this.view.trackRight - 24 - 36 * this.carScale;

    this.drawBackdrop();
    this.applyScaleToActors();
    this.drawTrack();
    this.layoutHud();
    this.layoutPauseButton();
    this.layoutControls();
    this.layoutOverlays();

    if (this.state === 'playing') {
      const py = this.playerY();
      const px = Phaser.Math.Clamp(this.player.x, this.playerMinX, this.playerMaxX);
      this.player.body.reset(px, py);
      for (const enemy of this.obstacles.getChildren()) {
        enemy.x = Phaser.Math.Clamp(enemy.x, this.view.trackLeft + 40, this.view.trackRight - 40);
      }
    }
  }

  applyScaleToActors() {
    const actors = [this.player, ...this.obstacles.getChildren(), ...this.orbs.getChildren()];
    for (const actor of actors) {
      if (!actor || !actor.body || !actor.texture) continue;
      const key = actor.texture.key;
      if (key === 'car-player') {
        if (this.state === 'playing') {
          actor.setScale(this.carScale);
          actor.body.setSize(34, 68, true);
        }
      } else if (key === 'barrier') {
        actor.setScale(this.carScale);
        actor.body.setSize(92, 34, true);
      } else if (key === 'spark') {
        actor.setScale(this.carScale * 0.9);
        actor.body.setCircle(11, 11, 11);
      } else {
        actor.setScale(this.carScale);
        actor.body.setSize(34, 68, true);
      }
    }
  }

  layoutHud() {
    const v = this.view;
    const padX = Phaser.Math.Clamp(v.width * 0.055, 16, 28);
    const top = 16;

    this.scoreLabel.setPosition(padX, top).setOrigin(0, 0);
    this.scoreValue.setPosition(padX - 2, top + 10).setOrigin(0, 0);
    this.bestLabel.setPosition(v.width - padX, top).setOrigin(1, 0);
    this.bestValue.setPosition(v.width - padX, top + 14).setOrigin(1, 0);
  }

  layoutPauseButton() {
    const x = this.view.centerX;
    const y = 36;
    const r = 21;
    const g = this.pauseButtonGfx;

    g.clear();
    g.fillStyle(C.cyan, 0.08);
    g.fillCircle(0, 0, r + 5);
    g.fillStyle(0x0c1830, 1);
    g.fillCircle(0, 0, r);
    g.lineStyle(2, C.cyan, 0.72);
    g.strokeCircle(0, 0, r);
    g.setPosition(x, y);

    this.pauseButtonIcon.setPosition(x, y).setDisplaySize(20, 20).setTint(C.cyan);
    this.pauseButtonZone.setPosition(x, y);
    this.setPauseButtonVisible(this.state === 'playing');
  }

  layoutControls() {
    const v = this.view;
    const g = this.bandGfx;
    g.clear();

    if (!this.isCoarse) {
      g.setVisible(false);
      this.setControlsEnabled(false);
      return;
    }

    g.setVisible(true);
    g.fillStyle(0x070a1c, 1);
    g.fillRect(0, v.playBottom, v.width, v.bandH);
    g.lineStyle(2, C.cyan, 0.34);
    g.lineBetween(0, v.playBottom + 1, v.width, v.playBottom + 1);
    g.lineStyle(1, C.magenta, 0.16);
    g.lineBetween(v.width * 0.22, v.playBottom + 1, v.width * 0.78, v.playBottom + 1);

    const r = Phaser.Math.Clamp(v.bandH * 0.27, 28, 42);
    const cy = v.playBottom + v.bandH * 0.47;
    const inset = Math.max(r + 30, v.width * 0.22);
    const positions = { left: inset, right: v.width - inset };

    for (const side of ['left', 'right']) {
      const control = this.controls[side];
      const x = positions[side];

      control.gfx.clear();
      control.gfx.fillStyle(control.color, 0.08);
      control.gfx.fillCircle(0, 0, r + 9);
      control.gfx.fillStyle(0x0c1830, 1);
      control.gfx.fillCircle(0, 0, r);
      control.gfx.lineStyle(3, control.color, 0.9);
      control.gfx.strokeCircle(0, 0, r);
      control.gfx.lineStyle(1.5, control.color, 0.22);
      control.gfx.strokeCircle(0, 0, r - 8);
      control.gfx.setPosition(x, cy).setScale(1);

      control.icon.setPosition(x, cy);
      control.icon.setDisplaySize(r * 1.1, r * 1.1);
      control.icon.setTint(control.color);
      control.icon.setData('baseScale', control.icon.scaleX);

      control.zone.setPosition(x, cy);
    }

    this.setControlsEnabled(this.state === 'playing');
    this.syncControlVisuals();
  }

  layoutOverlays() {
    const v = this.view;
    const cx = v.centerX;
    const pb = v.playBottom;

    // ----- menu
    const titleSize = Phaser.Math.Clamp(Math.min(v.width * 0.185, pb * 0.23), 38, 94);
    const titleTop = pb * 0.21;
    this.titleA.setFontSize(titleSize).setPosition(cx, titleTop);
    this.titleB.setFontSize(titleSize).setPosition(cx, titleTop + titleSize * 0.88);

    const tagY = titleTop + titleSize * 1.72;
    this.tagline.setFontSize(Phaser.Math.Clamp(v.width * 0.033, 10, 14)).setPosition(cx, tagY);

    const startSize = Phaser.Math.Clamp(v.width * 0.044, 13, 17);
    this.startHint.setText(this.isCoarse ? 'TAP TO START' : 'PRESS SPACE TO START');
    this.startHint.setFontSize(startSize);
    const startY = tagY + Phaser.Math.Clamp(titleSize * 0.86, 58, 84);
    this.startHint.setPosition(cx, startY);
    this.drawPill(this.startPill, cx, startY, this.startHint, C.cyan, C.cyan);

    this.menuGuide
      .setText(this.isCoarse ? 'HOLD THE ARROWS TO STEER' : '← →  OR  A D  TO STEER   ·   P TO PAUSE')
      .setFontSize(Phaser.Math.Clamp(v.width * 0.03, 10, 13))
      .setPosition(cx, startY + 46);

    // ----- game over
    const overSize = Phaser.Math.Clamp(Math.min(v.width * 0.13, pb * 0.17), 34, 66);
    const overTop = pb * 0.2;
    this.overTitle.setFontSize(overSize).setPosition(cx, overTop);
    const overScoreY = overTop + overSize * 1.06;
    this.overScore
      .setFontSize(Phaser.Math.Clamp(v.width * 0.062, 24, 38))
      .setPosition(cx, overScoreY);
    const overBestY = overScoreY + 42;
    this.overBest.setFontSize(Phaser.Math.Clamp(v.width * 0.034, 12, 16)).setPosition(cx, overBestY);
    const overNewY = overBestY + 26;
    this.overNew.setFontSize(Phaser.Math.Clamp(v.width * 0.03, 10, 13)).setPosition(cx, overNewY);

    this.overHint.setText(this.isCoarse ? 'TAP TO RETRY' : 'PRESS SPACE OR R TO RETRY');
    this.overHint.setFontSize(startSize);
    const overHintY = overNewY + 58;
    this.overHint.setPosition(cx, overHintY);
    this.drawPill(this.overPill, cx, overHintY, this.overHint, C.magenta, C.magenta);
    this.overGuide
      .setFontSize(Phaser.Math.Clamp(v.width * 0.03, 10, 13))
      .setPosition(cx, overHintY + 44);

    // ----- pause
    const pauseSize = Phaser.Math.Clamp(Math.min(v.width * 0.13, pb * 0.16), 36, 62);
    const pauseY = pb * 0.36;
    this.pauseTitle.setFontSize(pauseSize).setPosition(cx, pauseY);
    this.pauseHint.setText(this.isCoarse ? 'TAP TO RESUME' : 'PRESS P TO RESUME');
    this.pauseHint.setFontSize(startSize);
    const pauseHintY = pauseY + pauseSize * 1.18;
    this.pauseHint.setPosition(cx, pauseHintY);
    this.drawPill(this.pausePill, cx, pauseHintY, this.pauseHint, C.cyan, C.cyan);
    this.pauseSub.setPosition(cx, pauseHintY + 46);
  }

  // ---------------------------------------------------------------- update

  update(_time, delta) {
    if (!this.view) return;
    const dt = Math.min(delta, 50) / 1000;

    if (this.state === 'menu') {
      this.scroll += 120 * dt;
      this.drawTrack();
      return;
    }
    if (this.state !== 'playing') return;

    const v = this.view;
    this.elapsed += dt;
    this.speed = Math.min(this.baseSpeed + this.maxExtra, this.baseSpeed + this.elapsed * 6.4);

    const leftDown = this.held.left.size > 0 || this.cursors.left.isDown || this.keys.A.isDown;
    const rightDown = this.held.right.size > 0 || this.cursors.right.isDown || this.keys.D.isDown;
    const steer = (rightDown ? 1 : 0) - (leftDown ? 1 : 0);

    const maxVx = Math.max(250, v.trackW * 1.3);
    const targetVx = steer * maxVx;
    const response = 1 - Math.pow(0.0009, dt);
    const currentVx = this.player.body.velocity.x;
    const vx = Phaser.Math.Linear(currentVx, targetVx, response);
    this.player.setVelocity(vx, 0);

    if (this.player.x <= this.playerMinX && vx < 0) this.player.setVelocityX(0);
    if (this.player.x >= this.playerMaxX && vx > 0) this.player.setVelocityX(0);

    const targetAngle = (this.player.body.velocity.x / maxVx) * 16;
    this.player.setAngle(Phaser.Math.Linear(this.player.angle, targetAngle, 0.16));

    // Clamp after the physics step has had its say on position.
    if (this.player.x < this.playerMinX) this.player.x = this.playerMinX;
    if (this.player.x > this.playerMaxX) this.player.x = this.playerMaxX;

    this.scroll += this.speed * dt;
    this.distance += this.speed * dt;
    this.score = Math.floor(this.distance / 10) + this.bonus;

    if (this.score !== this.displayedScore) {
      this.displayedScore = this.score;
      this.scoreValue.setText(padScore(this.score));
    }

    this.spawnTimer -= delta;
    if (this.spawnTimer <= 0) {
      this.spawnObstacle();
      const baseGap = Phaser.Math.Clamp(700 - this.speed * 0.55, 390, 700);
      this.spawnTimer = baseGap + Phaser.Math.Between(-35, 70);
    }

    this.orbTimer -= delta;
    if (this.orbTimer <= 0) {
      this.spawnOrb();
      this.orbTimer = Phaser.Math.Between(1450, 2350);
    }

    for (const enemy of [...this.obstacles.getChildren()]) {
      if (!enemy.active || !enemy.body) continue;
      enemy.body.velocity.y = this.speed;

      if (enemy.y > v.playBottom + 95) {
        enemy.destroy();
        continue;
      }

      if (!enemy.getData('passed') && enemy.y > this.player.y + 58) {
        enemy.setData('passed', true);
        const dx = Math.abs(enemy.x - this.player.x);
        const threshold = (enemy.getData('halfWidth') || 24) + 26;
        if (dx < threshold) {
          this.bonus += 5;
          haptic('nearMiss');
          this.showFloat(this.player.x, this.player.y - 44, 'NEAR MISS +5', C.cyanCss);
        }
      }
    }

    for (const orb of [...this.orbs.getChildren()]) {
      if (!orb.active || !orb.body) continue;
      orb.body.velocity.y = this.speed * 0.95;
      if (orb.y > v.playBottom + 50) orb.destroy();
    }

    this.drawTrack();
    this.drawTrail();
  }
}
