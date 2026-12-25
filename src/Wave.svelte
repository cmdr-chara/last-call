<script lang="ts">
  import { coil } from "./lib/cord";
  import type { Speaker } from "./lib/phone";

  let { speaker, active }: { speaker?: Speaker; active: boolean } = $props();

  const WIDTH = 480;
  const CELLS = 48;
  const line = (levels: number[]) =>
    coil(8, WIDTH - 8, () => 32, (x) => 7 + 22 * (levels[Math.floor((x / WIDTH) * CELLS)] ?? 0), 11);
  const flat = line([]);
  let path = $state(flat);

  $effect(() => {
    if (!active || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const levels = new Array<number>(CELLS).fill(0);
    let frame = requestAnimationFrame(function draw() {
      levels.shift();
      levels.push(Math.min(1, (speaker?.level() ?? 0) * 1.6));
      path = line(levels);
      frame = requestAnimationFrame(draw);
    });
    return () => {
      cancelAnimationFrame(frame);
      path = flat;
    };
  });
</script>

<svg class="wave" viewBox="0 0 {WIDTH} 64" aria-hidden="true"><path d={path} /></svg>
