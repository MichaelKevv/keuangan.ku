<script lang="ts">
  /** Garis kumulatif bulan ini (tebal, berhenti di hari ini) vs bulan lalu (abu-abu, penuh). */
  let {
    current,
    previous,
    label,
    color = 'var(--accent-bright)',
  }: { current: number[]; previous: number[]; label: string; color?: string } = $props();

  const W = 300;
  const H = 90;
  const PAD = 4;

  const days = $derived(Math.max(current.length, previous.length, 2));
  const peak = $derived(Math.max(1, ...current, ...previous));
  const x = (i: number) => PAD + (i / (days - 1)) * (W - 2 * PAD);
  const y = (v: number) => H - PAD - (v / peak) * (H - 2 * PAD);
  const path = (arr: number[]) =>
    arr.map((v, i) => `${i === 0 ? 'M' : 'L'}${x(i)} ${y(v)}`).join(' ');
  const last = $derived(current.length - 1);
</script>

<svg viewBox="0 0 {W} {H}" class="w-full" role="img" aria-label={label}>
  <line x1={PAD} y1={H - PAD} x2={W - PAD} y2={H - PAD} style="stroke:var(--line)" />
  {#if previous.length > 1}
    <path
      d={path(previous)}
      fill="none"
      style="stroke:var(--line-strong)"
      stroke-width="2"
      stroke-linejoin="round"
    />
  {/if}
  {#if current.length > 1}
    <path
      d={path(current)}
      fill="none"
      style="stroke:{color}"
      stroke-width="2.5"
      stroke-linejoin="round"
    />
  {/if}
  {#if last >= 0}
    <circle cx={x(last)} cy={y(current[last] ?? 0)} r="3.5" style="fill:{color}" />
  {/if}
</svg>
