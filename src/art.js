// Procedural neon textures. Everything the game draws as a sprite is built once
// from Phaser Graphics and baked into a texture, so there are no image files to
// load and no network requests at boot.

function shape(points, cx, cy, scale = 1) {
  return points.map(([x, y]) => new Phaser.Geom.Point(cx + (x - cx) * scale, cy + (y - cy) * scale));
}

function drawCar(g, colors) {
  const outline = [
    [36, 5], [52, 16], [60, 40], [59, 88], [52, 102],
    [46, 107], [26, 107], [20, 102], [13, 88], [12, 40], [20, 16]
  ];
  const outlinePoints = shape(outline, 36, 56, 1);
  const glowPoints = shape(outline, 36, 56, 1.14);

  // Soft painted shadow keeps the car grounded against the road.
  g.fillStyle(0x000000, 0.34);
  g.fillEllipse(36, 65, 62, 98);

  // Neon halo and body.
  g.fillStyle(colors.glow, 0.2);
  g.fillPoints(glowPoints, true, true);
  g.fillStyle(colors.body, 1);
  g.fillPoints(outlinePoints, true, true);
  g.lineStyle(3, colors.edge, 1);
  g.strokePoints(outlinePoints, true, true);

  // Tires.
  g.fillStyle(0x050711, 1);
  g.fillRoundedRect(6, 29, 8, 19, 3);
  g.fillRoundedRect(58, 29, 8, 19, 3);
  g.fillRoundedRect(6, 70, 8, 19, 3);
  g.fillRoundedRect(58, 70, 8, 19, 3);

  // Windshield.
  const glass = shape([[20, 41], [52, 41], [55, 58], [17, 58]], 36, 50, 1);
  g.fillStyle(0x06142a, 0.96);
  g.fillPoints(glass, true, true);
  g.lineStyle(1.5, 0xa8f7ff, 0.55);
  g.strokePoints(glass, true, true);

  // Roof panel.
  g.fillStyle(colors.roof, 0.96);
  g.fillRoundedRect(21, 63, 30, 27, 7);
  g.lineStyle(1.5, colors.edge, 0.6);
  g.strokeRoundedRect(21, 63, 30, 27, 7);

  // Racing stripes.
  g.lineStyle(2, colors.accent, 0.86);
  g.lineBetween(36, 22, 36, 40);
  g.lineBetween(36, 62, 36, 96);
  g.lineBetween(24, 27, 31, 40);
  g.lineBetween(48, 27, 41, 40);

  // Headlight glow, then bright lamps.
  g.fillStyle(colors.edge, 0.45);
  g.fillRoundedRect(15, 15, 16, 10, 4);
  g.fillRoundedRect(41, 15, 16, 10, 4);
  g.fillStyle(0xf4feff, 0.98);
  g.fillRoundedRect(17, 17, 12, 6, 3);
  g.fillRoundedRect(43, 17, 12, 6, 3);

  // Tail lights.
  g.fillStyle(colors.accent, 0.95);
  g.fillRoundedRect(18, 95, 11, 5, 2);
  g.fillRoundedRect(43, 95, 11, 5, 2);
}

function drawBarrier(g) {
  // Halo and slab.
  g.fillStyle(0xff6b2f, 0.16);
  g.fillRoundedRect(2, 2, 100, 42, 14);
  g.fillStyle(0x2a1020, 1);
  g.fillRoundedRect(6, 6, 92, 34, 10);
  g.lineStyle(3, 0xff8a3d, 1);
  g.strokeRoundedRect(6, 6, 92, 34, 10);

  // Hazard chevrons.
  g.fillStyle(0xff8a3d, 0.95);
  for (let i = 0; i < 4; i++) {
    const x = 16 + i * 21;
    g.fillPoints(
      [
        new Phaser.Geom.Point(x, 35),
        new Phaser.Geom.Point(x + 9, 11),
        new Phaser.Geom.Point(x + 18, 11),
        new Phaser.Geom.Point(x + 9, 35)
      ],
      true,
      true
    );
  }

  // Thin highlight across the top edge.
  g.lineStyle(2, 0xffe0b8, 0.55);
  g.lineBetween(19, 10, 85, 10);
}

function drawSpark(g) {
  g.fillStyle(0x35f2ff, 0.1);
  g.fillCircle(22, 22, 21);
  g.fillStyle(0x35f2ff, 0.22);
  g.fillCircle(22, 22, 15);

  const outer = [
    new Phaser.Geom.Point(22, 4),
    new Phaser.Geom.Point(34, 22),
    new Phaser.Geom.Point(22, 40),
    new Phaser.Geom.Point(10, 22)
  ];
  g.fillStyle(0x4beeda, 1);
  g.fillPoints(outer, true, true);
  g.lineStyle(2, 0xd6ffff, 0.95);
  g.strokePoints(outer, true, true);

  const inner = [
    new Phaser.Geom.Point(22, 12),
    new Phaser.Geom.Point(28, 22),
    new Phaser.Geom.Point(22, 32),
    new Phaser.Geom.Point(16, 22)
  ];
  g.fillStyle(0xffffff, 0.98);
  g.fillPoints(inner, true, true);
}

export function createGameTextures(scene) {
  if (scene.textures.exists('car-player')) return;

  let g = scene.add.graphics();
  drawCar(g, {
    body: 0x0d3150,
    edge: 0x35f2ff,
    accent: 0xff3bd4,
    glow: 0x35f2ff,
    roof: 0x081d36
  });
  g.generateTexture('car-player', 72, 112);
  g.destroy();

  g = scene.add.graphics();
  drawCar(g, {
    body: 0x6b2b16,
    edge: 0xff9a3d,
    accent: 0xffd08a,
    glow: 0xff7a2f,
    roof: 0x2d130e
  });
  g.generateTexture('car-traffic-orange', 72, 112);
  g.destroy();

  g = scene.add.graphics();
  drawCar(g, {
    body: 0x4b1648,
    edge: 0xff3bd4,
    accent: 0xffa3ec,
    glow: 0xff3bd4,
    roof: 0x220a25
  });
  g.generateTexture('car-traffic-pink', 72, 112);
  g.destroy();

  g = scene.add.graphics();
  drawBarrier(g);
  g.generateTexture('barrier', 104, 46);
  g.destroy();

  g = scene.add.graphics();
  drawSpark(g);
  g.generateTexture('spark', 44, 44);
  g.destroy();
}
