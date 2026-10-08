import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { client, orpc } from "../lib/api";

export function useGallery(enabled: boolean) {
  return useQuery(orpc.gallery.list.queryOptions({ enabled, retry: false }));
}

function useGalleryInvalidator() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: orpc.gallery.key() });
}

/** Upload direto para o storage via URL pré-assinada, depois registra no banco. */
export function useUploadPhotos() {
  const invalidate = useGalleryInvalidator();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (files: File[]) => {
      const uploaded: string[] = [];
      for (const file of files) {
        const { url, key } = await client.gallery.presign({
          filename: file.name,
          contentType: file.type || "image/jpeg",
          sizeBytes: file.size,
        });
        const response = await fetch(url, {
          method: "PUT",
          body: file,
          headers: { "Content-Type": file.type || "image/jpeg" },
        });
        if (!response.ok) throw new Error(`Falha ao enviar ${file.name}`);
        await client.gallery.add({
          key,
          filename: file.name,
          contentType: file.type || "image/jpeg",
          sizeBytes: file.size,
          caption: "",
        });
        uploaded.push(key);
      }
      return uploaded;
    },
    onSuccess: () => {
      invalidate();
      queryClient.invalidateQueries({ queryKey: orpc.gallery.key() });
    },
  });
}

export function useUpdatePhoto() {
  const invalidate = useGalleryInvalidator();
  return useMutation(orpc.gallery.update.mutationOptions({ onSuccess: invalidate }));
}

export function useRemovePhoto() {
  const invalidate = useGalleryInvalidator();
  return useMutation(orpc.gallery.remove.mutationOptions({ onSuccess: invalidate }));
}
