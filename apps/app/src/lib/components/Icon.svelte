<script lang="ts">
  /**
   * Ikon garis satu warna (ikut currentColor). `svg` diambil dari #lib/icons (konstanta statis,
   * bukan input pengguna), mis. `<Icon svg={icons.trash} />`, agar hanya ikon terpakai yang dibundel.
   */
  let {
    svg,
    size = 20,
    class: cls = '',
  }: { svg: string; size?: number; class?: string } = $props();
</script>

<svg
  width={size}
  height={size}
  viewBox="0 0 24 24"
  fill="none"
  stroke="currentColor"
  stroke-width="1.9"
  stroke-linecap="round"
  stroke-linejoin="round"
  aria-hidden="true"
  class="shrink-0 {cls}"
>
  {@html svg}
</svg>
