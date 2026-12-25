<script lang="ts">
  import type { Speaker } from "./lib/phone";

  let { speaker, active }: { speaker?: Speaker; active: boolean } = $props();
  let canvas: HTMLCanvasElement;

  $effect(() => {
    const context = canvas.getContext("2d")!;
    const levels = new Array<number>(60).fill(0);
    const still = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let frame = 0;
    const draw = () => {
      levels.shift();
      levels.push(active && !still ? (speaker?.level() ?? 0) : 0);
      context.clearRect(0, 0, canvas.width, canvas.height);
      context.fillStyle = "#f3b34c";
      levels.forEach((level, index) => {
        const height = Math.max(3, level * canvas.height);
        context.fillRect(index * 8, (canvas.height - height) / 2, 4, height);
      });
      if (active || levels.some((level) => level > 0)) frame = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(frame);
  });
</script>

<canvas bind:this={canvas} width="480" height="72" aria-hidden="true"></canvas>
