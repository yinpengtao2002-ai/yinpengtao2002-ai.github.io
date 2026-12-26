interface FinanceModelPreviewProps {
  src: string;
  alt: string;
  compact?: boolean;
  priority?: boolean;
}

/**
 * 预览图都截自真实界面（scripts/capture-model-previews.mjs）。
 * 电脑卡片用宽图；手机上缩略图接近方形，换成同名的 -mobile 方图，标题和图表才不会被切掉。
 */
export default function FinanceModelPreview({ src, alt, compact = false, priority = false }: FinanceModelPreviewProps) {
  return (
    <div className={compact ? "finance-model-preview compact" : "finance-model-preview"}>
      <picture>
        <source media="(max-width: 768px)" srcSet={src.replace(/\.webp$/, "-mobile.webp")} />
        <img
          src={src}
          alt={alt}
          draggable={false}
          decoding="async"
          fetchPriority={priority ? "high" : undefined}
          className="finance-model-preview-image"
        />
      </picture>
    </div>
  );
}
