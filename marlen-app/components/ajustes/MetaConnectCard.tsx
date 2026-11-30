'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { chooseMetaPage, disconnectMetaPage, type MetaConnectStatus } from '@/app/actions/meta-connect';

const ERRORS: Record<string, string> = {
  apagado: 'Leads no está activado para este centro. Lo enciende OPS.',
  config: 'Faltan el id y el secreto de la app de Meta en el servidor. La bandeja y el alta manual siguen disponibles.',
  estado: 'La conexión no cuadra. Vuelve a intentarlo.',
  token: 'Meta no ha devuelto acceso.',
  paginas: 'Esa cuenta no tiene páginas de Facebook.',
  guardar: 'No se ha podido guardar la página. Vuelve a pulsar Actualizar conexión; si sigue, avisa a OPS.',
  migracion:
    'Falta aplicar la migración de Meta en la base de datos (token de anuncios). Avisa a OPS con «20261130140000_meta_user_token», luego Actualizar conexión.',
  ads_permiso:
    'Meta no concedió leer anuncios (ads_read). Pulsa Actualizar conexión otra vez y marca el permiso de anuncios.',
  ads_cuenta:
    'Meta no devolvió cuenta publicitaria. La bandeja de leads sigue; para Campañas usa un usuario que administre la cuenta de anuncios.',
};

const WARNS: Record<string, string> = {
  ads_cuenta:
    'Página conectada, pero no encontramos cuenta publicitaria. Si usas Campañas, revisa en Meta Business que tu usuario tenga acceso a la cuenta de anuncios y vuelve a Actualizar conexión.',
  elige_pagina:
    'Confirma la página del centro tocando su nombre abajo (debe ser la de los leads, p. ej. Tere Anllo, no otra marca).',
};

export default function MetaConnectCard({
  status,
  error,
  warn,
  oauthStartUrl,
}: {
  status: MetaConnectStatus;
  error?: string | null;
  warn?: string | null;
  oauthStartUrl: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [chooseError, setChooseError] = useState<string | null>(null);
  const notice = error ? ERRORS[error] ?? 'No se ha podido conectar.' : null;
  const warnNotice = warn ? WARNS[warn] ?? null : null;
  const connected = Boolean(status.pageId);
  const oauthHref = connected ? `${oauthStartUrl}?rerequest=1` : oauthStartUrl;

  if (!status.enabled) {
    return (
      <p className="text-body leading-snug text-ink-2">
        Leads no está activado para este centro. Lo enciende OPS. Cuando esté, aquí se conecta la página de Facebook.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      {notice && <p className="text-label font-semibold text-danger-fg">{notice}</p>}
      {warnNotice && <p className="text-label font-semibold text-ink-2">{warnNotice}</p>}
      {chooseError && <p className="text-label font-semibold text-danger-fg">{chooseError}</p>}
      {!status.configured && (
        <p className="text-body leading-snug text-ink-2">
          Faltan los anuncios: el servidor aún no tiene el id y el secreto de la app de Meta. Puedes dar de alta leads a mano en la bandeja.
        </p>
      )}
      {status.configured && !status.pageId && (
        <p className="text-body leading-snug text-ink-2">
          Conecta con Facebook para que los formularios entren solos y para ver anuncios activos en Campañas.
        </p>
      )}
      {status.pageId && (
        <div className="rounded-row bg-surface-soft px-4 py-3">
          <p className="text-body font-bold">{status.pageName || 'Página conectada'}</p>
          <p className="mt-1 text-label text-ink-2">
            {status.adAccountName || status.adAccountId || 'Sin cuenta publicitaria'}
          </p>
          <p className="mt-2 text-micro font-medium text-ink-3">
            Campañas:{' '}
            {status.adsCatalogReady
              ? 'permiso de anuncios guardado.'
              : 'falta token o cuenta publicitaria → Actualizar conexión (pide ads_read).'}
          </p>
        </div>
      )}
      {status.choices.length > 0 && (
        <div className="flex flex-col gap-2">
          <p className="text-label font-bold text-ink-2">
            {status.pageId
              ? 'Elige la página del centro (la que recibe los leads).'
              : 'Elige una página. En esta versión el centro usa una.'}
          </p>
          {status.choices.map(choice => (
            <button
              key={choice.id}
              type="button"
              disabled={pending}
              onClick={() => start(async () => {
                setChooseError(null);
                const res = await chooseMetaPage(choice.id);
                if (res.ok) router.refresh();
                else setChooseError(res.error ?? 'No se ha podido guardar la página.');
              })}
              className="min-h-[48px] rounded-row bg-surface-soft px-4 text-left text-body font-bold"
            >
              {choice.name}
            </button>
          ))}
        </div>
      )}
      {status.configured && (
        <>
          <p className="text-label leading-snug text-ink-2">
            Facebook pide abrir el permiso fuera del icono instalado. Se abre en el navegador; al terminar vuelves aquí.
          </p>
          <a
            href={oauthHref}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[48px] w-full items-center justify-center rounded-pill bg-ink px-4 text-body font-bold text-white no-underline"
          >
            {connected ? 'Actualizar conexión' : 'Reconectar con Facebook'}
          </a>
        </>
      )}
      {status.pageId && (
        <button
          type="button"
          disabled={pending}
          onClick={() => start(async () => {
            setChooseError(null);
            await disconnectMetaPage();
            router.refresh();
          })}
          className="min-h-[44px] text-label font-bold text-ink-2 underline"
        >
          Desconectar
        </button>
      )}
    </div>
  );
}