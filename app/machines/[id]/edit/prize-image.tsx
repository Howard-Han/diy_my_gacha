"use client";

import Image from "next/image";
import { useRef, useState } from "react";
import { prizeImageUrl } from "@/lib/machines/images";
import { shrinkImage } from "@/lib/machines/shrink-image";

export function PrizeImage({
  path,
  label,
  onChange,
  onUploading,
}: {
  path: string | null;
  label: string;
  onChange: (path: string | null) => void;
  onUploading: (uploading: boolean) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function upload(file: File) {
    setError(null);
    setUploading(true);
    onUploading(true);
    try {
      const shrunk = await shrinkImage(file);
      if ("error" in shrunk) return setError(shrunk.error);
      const body = new FormData();
      body.set("file", shrunk.file, "image");
      const response = await fetch("/api/prize-images", { method: "POST", body });
      const result: { path?: string; error?: string } = await response.json();
      if (result.path) onChange(result.path);
      else setError(result.error ?? "上傳失敗，請再試一次。");
    } catch {
      setError("上傳失敗，請確認網路後再試。");
    } finally {
      setUploading(false);
      onUploading(false);
    }
  }

  return (
    <div className="w-20 shrink-0 text-center text-sm">
      <button type="button" disabled={uploading} onClick={() => input.current?.click()}
        aria-label={`${path ? "更換" : "加入"}${label}的圖片`}
        className="flex size-20 cursor-pointer items-center justify-center overflow-hidden rounded-xl border-2 border-dashed border-[#a08b97] bg-white font-bold text-muted hover:border-ink">
        {uploading ? "上傳中" : path ? (
          <Image src={prizeImageUrl(path)} alt="" width={80} height={80} unoptimized className="size-full object-cover" />
        ) : "加圖片"}
      </button>
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = ""; // 讓同一個檔案可以再選一次
          if (file) void upload(file);
        }} />
      {path && !uploading && (
        <button type="button" onClick={() => onChange(null)} aria-label={`移除${label}的圖片`}
          className="min-h-9 cursor-pointer font-bold text-red-dark underline">
          移除圖片
        </button>
      )}
      {error && <p role="alert" className="mt-1 font-bold text-red-dark">{error}</p>}
    </div>
  );
}
