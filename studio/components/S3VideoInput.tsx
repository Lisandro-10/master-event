import { useCallback, useEffect, useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { set, setIfMissing, unset, useClient, type ObjectInputProps } from "sanity";
import { Box, Button, Card, Flex, Spinner, Stack, Text } from "@sanity/ui";
import { ResetIcon } from "@sanity/icons/Reset";
import { UploadIcon } from "@sanity/icons/Upload";
import { WarningOutlineIcon } from "@sanity/icons/WarningOutline";
import { apiVersion, uploadApiBase } from "../env";

// ─── Tipos ────────────────────────────────────────────────────────────────────

type Status = "uploading" | "processing" | "ready" | "error";

interface S3VideoValue {
  _type?: "s3Video";
  _key?: string;
  originalFilename?: string;
  rawKey?: string;
  status?: Status;
  statusChangedAt?: string;
  src?: string;
  poster?: string;
  width?: number;
  height?: number;
  duration?: number;
  errorMessage?: string;
}

interface SignResponse {
  uploadUrl: string;
  key: string;
  contentType: string;
}

// ─── Constantes ───────────────────────────────────────────────────────────────

const MAX_BYTES = 2 * 1024 ** 3; // 2 GB, igual que /api/video-upload
const STUCK_AFTER_MS = 20 * 60 * 1000; // corrección 17
const VIDEO_EXTENSIONS = ["mp4", "mov", "m4v", "webm", "mkv", "avi", "3gp", "mts"];

// ─── Helpers ──────────────────────────────────────────────────────────────────

function extensionOf(name: string): string {
  const i = name.lastIndexOf(".");
  return i === -1 ? "" : name.slice(i + 1).toLowerCase();
}

function isVideoFile(file: File): boolean {
  return file.type.startsWith("video/") || VIDEO_EXTENSIONS.includes(extensionOf(file.name));
}

function formatBytes(bytes: number): string {
  if (bytes >= 1024 ** 3) return `${(bytes / 1024 ** 3).toFixed(1)} GB`;
  return `${Math.round(bytes / 1024 ** 2)} MB`;
}

/**
 * Token del usuario logueado en el Studio. Con `loginMethod: "token"` el cliente lo trae
 * en su config; si no, se lee de localStorage, donde el Studio lo guarda.
 */
function getUserToken(client: ReturnType<typeof useClient>): string | undefined {
  const config = client.config();
  if (config.token) return config.token;
  try {
    const raw = window.localStorage.getItem(`__studio_auth_token_${config.projectId}`);
    if (raw) return (JSON.parse(raw) as { token?: string }).token;
  } catch {
    // ignorar: se informa como "sesión no encontrada"
  }
  return undefined;
}

function putWithProgress(
  url: string,
  file: File,
  contentType: string,
  onProgress: (fraction: number) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    // Tiene que ser exactamente el mismo Content-Type que se firmó (corrección 12)
    xhr.setRequestHeader("Content-Type", contentType);
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(e.loaded / e.total);
    };
    xhr.onload = () =>
      xhr.status >= 200 && xhr.status < 300
        ? resolve()
        : reject(new Error(`S3 respondió ${xhr.status}. ${xhr.responseText.slice(0, 200)}`));
    xhr.onerror = () => reject(new Error("Se cortó la conexión durante la subida."));
    xhr.onabort = () => reject(new Error("La subida se canceló."));
    xhr.send(file);
  });
}

// ─── Componente ───────────────────────────────────────────────────────────────

export function S3VideoInput(props: ObjectInputProps) {
  const { onChange, readOnly } = props;
  const value = props.value as S3VideoValue | undefined;
  const client = useClient({ apiVersion });

  const [uploading, setUploading] = useState(false);
  const [progress, setProgress] = useState(0);
  const [localError, setLocalError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [now, setNow] = useState(() => Date.now());

  const fileInputRef = useRef<HTMLInputElement>(null);
  const lastFileRef = useRef<File | null>(null);
  // Último valor del formulario, para no pisar un "ready" que escribió la Lambda
  const valueRef = useRef(value);
  valueRef.current = value;

  // Aviso al cerrar la pestaña mientras sube
  useEffect(() => {
    if (!uploading) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [uploading]);

  // Reloj para detectar items trabados en "processing"
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(id);
  }, []);

  const startUpload = useCallback(
    async (file: File) => {
      setLocalError(null);

      if (!isVideoFile(file)) {
        setLocalError("Ese archivo no es un video. Para fotos usá la opción «Foto» de la galería.");
        return;
      }
      if (file.size > MAX_BYTES) {
        setLocalError(`El video pesa ${formatBytes(file.size)} y el máximo es 2 GB.`);
        return;
      }
      if (!uploadApiBase) {
        setLocalError("Falta configurar SANITY_STUDIO_UPLOAD_API en el Studio.");
        return;
      }
      const token = getUserToken(client);
      if (!token) {
        setLocalError("No se encontró tu sesión. Cerrá sesión y volvé a entrar.");
        return;
      }

      lastFileRef.current = file;
      setUploading(true);
      setProgress(0);
      const stamp = () => new Date().toISOString();

      onChange([
        setIfMissing({ _type: "s3Video" }),
        set(file.name, ["originalFilename"]),
        set("uploading", ["status"]),
        set(stamp(), ["statusChangedAt"]),
        unset(["rawKey"]),
        unset(["src"]),
        unset(["poster"]),
        unset(["width"]),
        unset(["height"]),
        unset(["duration"]),
        unset(["errorMessage"]),
      ]);

      try {
        // 1. Pedir la URL firmada con el token del usuario
        const res = await fetch(`${uploadApiBase}/api/video-upload`, {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
          body: JSON.stringify({ filename: file.name, contentType: file.type, size: file.size }),
        });
        const body = (await res.json().catch(() => ({}))) as Partial<SignResponse> & { error?: string };
        if (!res.ok || !body.uploadUrl || !body.key || !body.contentType) {
          throw new Error(body.error || `El servidor respondió ${res.status}.`);
        }

        // 2. Guardar rawKey ANTES del PUT (corrección 3): la Lambda busca el item por esta key
        onChange(set(body.key, ["rawKey"]));

        // 3. Subida directa a S3
        await putWithProgress(body.uploadUrl, file, body.contentType, setProgress);

        // 4. Pasa a "processing", salvo que la Lambda ya lo haya marcado
        if (valueRef.current?.status === "uploading") {
          onChange([set("processing", ["status"]), set(stamp(), ["statusChangedAt"])]);
        }
        lastFileRef.current = null;
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        setLocalError(message);
        onChange([
          set("error", ["status"]),
          set(stamp(), ["statusChangedAt"]),
          set(`Falló la subida: ${message}`.slice(0, 300), ["errorMessage"]),
        ]);
      } finally {
        setUploading(false);
      }
    },
    [client, onChange],
  );

  /** Reintentar: si el archivo sigue en memoria se vuelve a subir; si no, se vacía el item. */
  const retry = useCallback(() => {
    setLocalError(null);
    if (lastFileRef.current) {
      void startUpload(lastFileRef.current);
      return;
    }
    onChange([
      unset(["rawKey"]),
      unset(["status"]),
      unset(["statusChangedAt"]),
      unset(["src"]),
      unset(["poster"]),
      unset(["width"]),
      unset(["height"]),
      unset(["duration"]),
      unset(["errorMessage"]),
      unset(["originalFilename"]),
    ]);
  }, [onChange, startUpload]);

  const onFileSelected = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) void startUpload(file);
  };

  const onDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOver(false);
    if (readOnly || uploading) return;
    const file = e.dataTransfer.files?.[0];
    if (file) void startUpload(file);
  };

  // ─── Render ─────────────────────────────────────────────────────────────────

  const status = value?.status;
  const changedAt = value?.statusChangedAt ? Date.parse(value.statusChangedAt) : NaN;
  const isStuck =
    !uploading &&
    (status === "processing" || status === "uploading") &&
    Number.isFinite(changedAt) &&
    now - changedAt > STUCK_AFTER_MS;

  const hiddenInput = (
    <input
      ref={fileInputRef}
      type="file"
      accept="video/*,.mov,.mp4,.m4v,.webm,.mkv,.3gp"
      style={{ display: "none" }}
      onChange={onFileSelected}
    />
  );

  // Subiendo (en esta pestaña)
  if (uploading) {
    const pct = Math.round(progress * 100);
    return (
      <Card padding={4} radius={2} border tone="primary">
        <Stack gap={3}>
          <Text weight="semibold">Subiendo {value?.originalFilename ?? "video"}… {pct}%</Text>
          <Box style={{ height: 8, borderRadius: 4, background: "var(--card-border-color)" }}>
            <Box
              style={{
                width: `${pct}%`,
                height: "100%",
                borderRadius: 4,
                background: "var(--card-focus-ring-color)",
                transition: "width 0.3s",
              }}
            />
          </Box>
          <Text size={1} muted>
            No cierres esta pestaña hasta que termine la subida.
          </Text>
        </Stack>
      </Card>
    );
  }

  // Listo
  if (status === "ready" && value?.src) {
    return (
      <Stack gap={3}>
        <video
          src={value.src}
          poster={value.poster}
          controls
          preload="none"
          playsInline
          style={{ width: "100%", maxHeight: 360, background: "#000", borderRadius: 4 }}
        />
        <Text size={1} muted>
          ✅ Video listo{value.originalFilename ? ` · ${value.originalFilename}` : ""}. Publicá el evento para
          que aparezca en el sitio.
        </Text>
      </Stack>
    );
  }

  // Trabado o con error
  if (isStuck || status === "error") {
    return (
      <Card padding={4} radius={2} border tone="critical">
        {hiddenInput}
        <Stack gap={3}>
          <Flex gap={2} align="center">
            <WarningOutlineIcon />
            <Text weight="semibold">
              {isStuck ? "El video lleva más de 20 minutos procesándose." : "No se pudo procesar el video."}
            </Text>
          </Flex>
          {(localError || value?.errorMessage) && (
            <Text size={1} muted>
              {localError || value?.errorMessage}
            </Text>
          )}
          <Flex gap={2} wrap="wrap">
            <Button
              icon={ResetIcon}
              text={lastFileRef.current ? "Reintentar" : "Volver a subir"}
              tone="primary"
              disabled={readOnly}
              onClick={retry}
            />
          </Flex>
        </Stack>
      </Card>
    );
  }

  // Procesando (la Lambda está trabajando)
  if (status === "processing" || status === "uploading") {
    return (
      <Card padding={4} radius={2} border tone="caution">
        <Flex gap={3} align="center">
          <Spinner muted />
          <Stack gap={2}>
            <Text weight="semibold">Procesando {value?.originalFilename ?? "el video"}…</Text>
            <Text size={1} muted>
              Tarda unos minutos. Podés seguir editando o cerrar: se actualiza solo.
            </Text>
          </Stack>
        </Flex>
      </Card>
    );
  }

  // Vacío: zona para arrastrar
  return (
    <Card
      padding={5}
      radius={2}
      border
      tone={dragOver ? "primary" : "default"}
      style={{ borderStyle: "dashed", cursor: readOnly ? "default" : "pointer", textAlign: "center" }}
      onDragOver={(e: DragEvent<HTMLDivElement>) => {
        e.preventDefault();
        if (!readOnly) setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={onDrop}
      onClick={() => !readOnly && fileInputRef.current?.click()}
    >
      {hiddenInput}
      <Stack gap={3}>
        <Flex justify="center">
          <UploadIcon style={{ fontSize: 32 }} />
        </Flex>
        <Text weight="semibold">Arrastrá el video acá o tocá para elegirlo</Text>
        <Text size={1} muted>
          Tal cual sale del celular (.mov, .mp4…), hasta 2 GB.
        </Text>
        {localError && (
          <Text size={1} style={{ color: "var(--card-badge-critical-dot-color, #e03e2f)" }}>
            {localError}
          </Text>
        )}
      </Stack>
    </Card>
  );
}
