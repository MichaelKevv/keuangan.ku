<script lang="ts">
  import { t as _ } from '@tl/core';
  import { clearPin, isValidPin, lockEnabled, setPin, verifyPin } from '#lib/lock';

  let enabled = $state(lockEnabled());
  let mode = $state<'idle' | 'set' | 'off'>('idle');
  let pin = $state('');
  let confirmPin = $state('');
  let error = $state('');
  let message = $state('');
  let busy = $state(false);

  function open(m: 'set' | 'off') {
    mode = m;
    pin = confirmPin = error = message = '';
  }

  async function submit(e: SubmitEvent) {
    e.preventDefault();
    if (busy) return;
    busy = true;
    error = '';
    try {
      if (mode === 'set') {
        if (!isValidPin(pin)) error = _('PIN harus 4–8 angka.');
        else if (pin !== confirmPin) error = _('Konfirmasi PIN tidak sama.');
        else {
          await setPin(pin);
          enabled = true;
          mode = 'idle';
          message = _(
            'Kunci PIN aktif. Aplikasi terkunci lagi setelah 30 detik di latar belakang.',
          );
        }
      } else if (mode === 'off') {
        const r = await verifyPin(pin);
        if (r.ok) {
          clearPin();
          enabled = false;
          mode = 'idle';
          message = _('Kunci PIN dimatikan.');
        } else {
          error =
            r.waitMs > 0
              ? _('Coba lagi dalam {0} detik.', Math.ceil(r.waitMs / 1000))
              : _('PIN salah.');
        }
      }
    } finally {
      pin = confirmPin = '';
      busy = false;
    }
  }
</script>

<section class="card flex flex-col gap-3 p-4 lg:p-5" aria-labelledby="sec-title">
  <h2 id="sec-title" class="section-title">{_('Keamanan')}</h2>
  <p class="text-sm text-muted">
    {_(
      'Kunci PIN menutup layar aplikasi dari orang lain yang memegang HP Anda. Data di perangkat tidak dienkripsi; kunci biometrik dan enkripsi menyusul.',
    )}
  </p>
  {#if message}<p class="notice notice-ok" role="status">{message}</p>{/if}
  {#if mode === 'idle'}
    {#if enabled}
      <button class="btn btn-danger justify-start" onclick={() => open('off')}>
        {_('Matikan kunci PIN')}
      </button>
    {:else}
      <button class="btn btn-secondary justify-start" onclick={() => open('set')}>
        {_('Aktifkan kunci PIN')}
      </button>
    {/if}
  {:else}
    <form onsubmit={submit} class="flex flex-col gap-3">
      <label class="field-label">
        {mode === 'set' ? _('PIN baru (4–8 angka)') : _('PIN saat ini')}
        <input
          class="field num"
          type="password"
          inputmode="numeric"
          autocomplete="off"
          maxlength="8"
          bind:value={pin}
        />
      </label>
      {#if mode === 'set'}
        <label class="field-label">
          {_('Ulangi PIN')}
          <input
            class="field num"
            type="password"
            inputmode="numeric"
            autocomplete="off"
            maxlength="8"
            bind:value={confirmPin}
          />
        </label>
      {/if}
      {#if error}<p class="notice notice-error" role="alert">{error}</p>{/if}
      <div class="flex gap-2">
        <button type="button" class="btn btn-secondary flex-1" onclick={() => (mode = 'idle')}>
          {_('Batal')}
        </button>
        <button class="btn btn-primary flex-1" disabled={busy}>{_('Simpan')}</button>
      </div>
    </form>
  {/if}
</section>
