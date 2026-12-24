<script lang="ts">
  import { t as _ } from '@tl/core';
  import { askNotificationPermission } from '#lib/device';
  import { remindersOn, setReminders } from '#lib/glance';

  let on = $state(remindersOn());
  let error = $state('');

  async function change(e: Event & { currentTarget: HTMLInputElement }) {
    const want = e.currentTarget.checked;
    error = '';
    try {
      if (want && !(await askNotificationPermission())) {
        error = _('Izinkan notifikasi untuk Secukupnya di pengaturan HP, lalu coba lagi.');
        on = false;
        return;
      }
      await setReminders(want);
      on = want;
    } catch {
      on = remindersOn();
      error = _('Pengingat belum bisa diatur. Coba lagi.');
    }
  }
</script>

<label class="flex min-h-11 cursor-pointer items-center gap-3">
  <span class="flex-1">
    <span class="block text-sm font-semibold">{_('Ingatkan tagihan')}</span>
    <span class="block text-xs text-muted">
      {_('Sehari sebelum dan pada hari jatuh tempo, sekitar jam 9 pagi.')}
    </span>
  </span>
  <input type="checkbox" class="size-5 accent-accent" bind:checked={on} onchange={change} />
</label>
{#if error}<p class="text-sm text-expense" role="alert">{error}</p>{/if}
