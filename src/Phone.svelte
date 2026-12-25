<script lang="ts">
  import { coil } from "./lib/cord";

  let { lifted, label }: { lifted: boolean; label: string } = $props();

  const sag = (x: number) => 452 + 42 * Math.sin((Math.max(x + 700, 0) / 860) * Math.PI);
  const cord = coil(-1600, 158, sag, () => 15, 19);
  const holes = Array.from({ length: 10 }, (_, index) => {
    const angle = ((index * 29 - 20) * Math.PI) / 180;
    return { x: 380 + Math.cos(angle) * 66, y: 338 - Math.sin(angle) * 66 };
  });
</script>

<svg class={["telephone", { lifted }]} viewBox="0 0 760 560" role="img" aria-label={label}>
  <ellipse cx="400" cy="512" rx="330" ry="24" fill="#0b2322" />
  <path class="cord" d={cord} />
  <path fill="#9d2a1b" d="M150 470h460l12 28q2 14-14 14H152q-16 0-14-14z" />
  <path fill="#d03e2a" d="M262 178h236q34 0 48 32l78 248q8 30-24 30H160q-32 0-24-30l78-248q14-32 48-32z" />
  <path fill="#b93321" d="M498 178q34 0 48 32l78 248q8 30-24 30h-52z" />
  <path fill="#9d2a1b" d="M248 144h44v52h-44zM468 144h44v52h-44z" />
  <circle cx="380" cy="338" r="104" fill="#9d2a1b" />
  <circle cx="380" cy="338" r="96" fill="#edf3ef" />
  {#each holes as hole}<circle cx={hole.x} cy={hole.y} r="14" fill="#1d2726" />{/each}
  <circle cx="380" cy="338" r="36" fill="#f3b34c" />
  <path fill="#9d2a1b" d="M452 402l34 14-5 11-35-13z" />
  <g class="handset">
    <path fill="#d03e2a" d="M150 92q230-78 460 0 34 12 34 46v28q0 18-18 18H526q-18 0-18-18v-20q-128-26-256 0v20q0 18-18 18H134q-18 0-18-18v-28q0-34 34-46z" />
    <path fill="#e8604b" d="M168 98q212-68 424 0-212-44-424 0z" />
    <path fill="#9d2a1b" d="M124 184h118v12q0 8-8 8H132q-8 0-8-8zM518 184h118v12q0 8-8 8H526q-8 0-8-8z" />
  </g>
</svg>
