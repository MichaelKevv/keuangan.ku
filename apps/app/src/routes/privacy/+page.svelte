<script lang="ts">
  import { t as _, dateLocale, lang } from '@tl/core';
  import { BRAND } from '@tl/shared/brand';
  import { PRIVACY_DATE, privacySections } from '#lib/legal/privacy';

  const date = new Date(PRIVACY_DATE).toLocaleDateString(dateLocale(), {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
</script>

<svelte:head>
  <title>{_('Kebijakan privasi')} · {BRAND.name}</title>
</svelte:head>

<main class="page" lang={lang()}>
  <header class="page-head">
    <h1>{_('Kebijakan privasi')}</h1>
  </header>
  <article class="card flex max-w-3xl flex-col gap-6 p-5 leading-relaxed lg:p-8">
    <p class="text-sm text-muted">
      {BRAND.name}, {BRAND.owner}. {_('Berlaku sejak {0}', date)}.
    </p>
    {#each privacySections() as s (s.title)}
      <section class="flex flex-col gap-2">
        <h2 class="text-lg font-bold">{s.title}</h2>
        {#each s.text as p (p)}<p>{p}</p>{/each}
        {#if s.list}
          <ul class="list-disc space-y-1.5 pl-5">
            {#each s.list as l (l)}<li>{l}</li>{/each}
          </ul>
        {/if}
      </section>
    {/each}
    {#if BRAND.contactEmail}
      <section class="flex flex-col gap-2">
        <h2 class="text-lg font-bold">{_('Hubungi kami')}</h2>
        <p>
          <a class="text-accent underline" href="mailto:{BRAND.contactEmail}">
            {BRAND.contactEmail}
          </a>
        </p>
      </section>
    {/if}
  </article>
</main>
