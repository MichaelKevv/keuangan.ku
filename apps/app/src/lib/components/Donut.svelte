<script lang="ts">
  /** Donut SVG buatan sendiri (tanpa library grafik). Irisan = stroke-dasharray pada satu lingkaran. */
  let {
    slices,
    label,
    center,
  }: {
    slices: { value: number; color: string }[];
    /** Deskripsi untuk pembaca layar. */
    label: string;
    /** Teks di tengah (mis. total). */
    center?: string;
  } = $props();

  const R = 40;
  const C = 2 * Math.PI * R;
  const total = $derived(slices.reduce((s, x) => s + x.value, 0));
  const arcs = $derived.by(() => {
    let offset = 0;
    return slices
      .filter((s) => s.value > 0)
      .map((s) => {
        const len = (s.value / total) * C;
        const arc = { color: s.color, len, offset };
        offset += len;
        return arc;
      });
  });
</script>

<svg viewBox="0 0 100 100" class="mx-auto w-full max-w-60" role="img" aria-label={label}>
  <circle cx="50" cy="50" r={R} fill="none" style="stroke:var(--surface-2)" stroke-width="14" />
  {#if total > 0}
    <g transform="rotate(-90 50 50)">
      {#each arcs as a, i (i)}
        <circle
          cx="50"
          cy="50"
          r={R}
          fill="none"
          stroke={a.color}
          stroke-width="14"
          stroke-dasharray="{Math.max(0, a.len - (arcs.length > 1 ? 0.6 : 0))} {C}"
          stroke-dashoffset={-a.offset}
        />
      {/each}
    </g>
  {/if}
  {#if center}
    <text x="50" y="52" text-anchor="middle" font-size="7" font-weight="700" style="fill:var(--fg)">
      {center}
    </text>
  {/if}
</svg>
