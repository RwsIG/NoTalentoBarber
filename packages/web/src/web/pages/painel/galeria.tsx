import JSZip from "jszip";
import { Check, Download, Package, Trash2, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { EmptyState, PainelLayout, PanelLoader } from "../../components/painel/layout";
import { useToast } from "../../components/ui/toast";
import { dateBr, errorMessage } from "../../lib/format";
import {
  useGallery,
  useRemovePhoto,
  useUpdatePhoto,
  useUploadPhotos,
} from "../../queries/gallery";

export default function GaleriaPage() {
  return (
    <PainelLayout
      title="GALERIA"
      subtitle="Suba as fotos do celular, guarde aqui e baixe quando quiser postar."
    >
      {() => <GaleriaContent />}
    </PainelLayout>
  );
}

function GaleriaContent() {
  const toast = useToast();
  const gallery = useGallery(true);
  const upload = useUploadPhotos();
  const update = useUpdatePhoto();
  const remove = useRemovePhoto();
  const inputRef = useRef<HTMLInputElement>(null);
  const [zipping, setZipping] = useState(false);
  const [confirmId, setConfirmId] = useState<number | null>(null);
  const [captionId, setCaptionId] = useState<number | null>(null);
  const [caption, setCaption] = useState("");

  async function handleFiles(files: FileList | null) {
    if (!files || files.length === 0) return;
    try {
      await upload.mutateAsync(Array.from(files));
      toast.push(
        files.length === 1 ? "Foto enviada." : `${files.length} arquivos enviados.`,
        "success",
      );
    } catch (error) {
      toast.push(errorMessage(error), "error");
    } finally {
      if (inputRef.current) inputRef.current.value = "";
    }
  }

  async function downloadOne(url: string, filename: string) {
    try {
      const response = await fetch(url);
      const blob = await response.blob();
      triggerDownload(URL.createObjectURL(blob), filename);
    } catch {
      toast.push("Não foi possível baixar o arquivo.", "error");
    }
  }

  async function downloadZip() {
    const photos = gallery.data ?? [];
    if (photos.length === 0) return;
    setZipping(true);
    try {
      const zip = new JSZip();
      for (const photo of photos) {
        const response = await fetch(photo.url);
        zip.file(photo.filename, await response.blob());
      }
      const blob = await zip.generateAsync({ type: "blob" });
      triggerDownload(URL.createObjectURL(blob), "galeria-alerhand.zip");
      toast.push("Backup gerado.", "success");
    } catch (error) {
      toast.push(errorMessage(error, "Falha ao gerar o .zip."), "error");
    } finally {
      setZipping(false);
    }
  }

  async function togglePosted(id: number, posted: boolean) {
    try {
      await update.mutateAsync({ id, posted });
    } catch (error) {
      toast.push(errorMessage(error), "error");
    }
  }

  async function saveCaption(id: number) {
    try {
      await update.mutateAsync({ id, caption: caption.trim() });
      setCaptionId(null);
      toast.push("Legenda salva.", "success");
    } catch (error) {
      toast.push(errorMessage(error), "error");
    }
  }

  async function destroy(id: number) {
    try {
      await remove.mutateAsync({ id });
      setConfirmId(null);
      toast.push("Arquivo excluído.", "success");
    } catch (error) {
      toast.push(errorMessage(error), "error");
    }
  }

  const photos = gallery.data ?? [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <input
          ref={inputRef}
          type="file"
          accept="image/*,video/*"
          multiple
          className="hidden"
          onChange={(event) => handleFiles(event.target.files)}
        />
        <button
          type="button"
          className="btn-primary"
          disabled={upload.isPending}
          onClick={() => inputRef.current?.click()}
        >
          <Upload className="size-4" />
          {upload.isPending ? "Enviando..." : "Enviar fotos"}
        </button>
        <button
          type="button"
          className="btn-ghost"
          disabled={zipping || photos.length === 0}
          onClick={downloadZip}
        >
          <Package className="size-4" />
          {zipping ? "Gerando .zip..." : "Baixar tudo (.zip)"}
        </button>
        <p className="text-sm text-ash">
          {photos.length} {photos.length === 1 ? "arquivo" : "arquivos"}
        </p>
      </div>

      {gallery.isLoading ? (
        <PanelLoader label="Carregando galeria..." />
      ) : photos.length === 0 ? (
        <EmptyState text="Nenhuma foto ainda. Toque em “Enviar fotos” para subir direto do celular." />
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {photos.map((photo) => (
            <div key={photo.id} className="card-base overflow-hidden">
              <div className="relative aspect-square bg-ink-3">
                {photo.contentType.startsWith("video/") ? (
                  <video src={photo.url} controls className="size-full object-cover" />
                ) : (
                  <img
                    src={photo.url}
                    alt={photo.caption || photo.filename}
                    loading="lazy"
                    className="size-full object-cover"
                  />
                )}
                {photo.posted && (
                  <span className="absolute left-2 top-2 rounded border border-leaf/40 bg-ink/80 px-2 py-0.5 text-[10px] uppercase tracking-widest text-leaf">
                    Postado
                  </span>
                )}
              </div>
              <div className="space-y-3 p-3">
                {captionId === photo.id ? (
                  <div className="flex gap-2">
                    <input
                      className="field py-2"
                      value={caption}
                      placeholder="Legenda"
                      onChange={(event) => setCaption(event.target.value)}
                    />
                    <button
                      type="button"
                      className="btn-primary px-3 py-2"
                      disabled={update.isPending}
                      onClick={() => saveCaption(photo.id)}
                    >
                      OK
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    className="block w-full text-left text-sm text-ash hover:text-bone"
                    onClick={() => {
                      setCaptionId(photo.id);
                      setCaption(photo.caption ?? "");
                    }}
                  >
                    {photo.caption || "Adicionar legenda"}
                  </button>
                )}

                <p className="text-xs text-ash">
                  {photo.createdAt ? dateBr(String(photo.createdAt).slice(0, 10)) : ""}
                </p>

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    className="btn-ghost px-2.5 py-1.5"
                    title="Baixar"
                    onClick={() => downloadOne(photo.url, photo.filename)}
                  >
                    <Download className="size-4" />
                  </button>
                  <button
                    type="button"
                    className="btn-ghost px-2.5 py-1.5"
                    disabled={update.isPending}
                    onClick={() => togglePosted(photo.id, !photo.posted)}
                  >
                    <Check className="size-4" />
                    {photo.posted ? "Não postado" : "Postado"}
                  </button>
                  {confirmId === photo.id ? (
                    <>
                      <button
                        type="button"
                        className="btn-danger px-2.5 py-1.5"
                        disabled={remove.isPending}
                        onClick={() => destroy(photo.id)}
                      >
                        Confirmar
                      </button>
                      <button
                        type="button"
                        className="btn-ghost px-2.5 py-1.5"
                        onClick={() => setConfirmId(null)}
                      >
                        Não
                      </button>
                    </>
                  ) : (
                    <button
                      type="button"
                      className="btn-danger px-2.5 py-1.5"
                      title="Excluir"
                      onClick={() => setConfirmId(photo.id)}
                    >
                      <Trash2 className="size-4" />
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function triggerDownload(href: string, filename: string) {
  const link = document.createElement("a");
  link.href = href;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(href), 5000);
}
