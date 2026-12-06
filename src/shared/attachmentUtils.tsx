import { createPortal } from 'react-dom';
import { Download, FileText, X } from 'lucide-react';

export type AttachmentData = {
  name: string;
  dataUrl: string;
};

const MAX_PDF_BYTES = 2 * 1024 * 1024;
const MAX_IMAGE_DIM = 1200;

export async function readAndCompressAttachment(file: File): Promise<AttachmentData> {
  if (file.type === 'application/pdf') {
    if (file.size > MAX_PDF_BYTES) {
      throw new Error('PDF file must be 2 MB or smaller.');
    }
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Unable to read PDF file.'));
      reader.readAsDataURL(file);
    });
    return { name: file.name, dataUrl };
  }

  if (file.type.startsWith('image/')) {
    const rawUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Unable to read image file.'));
      reader.readAsDataURL(file);
    });
    const compressedUrl = await new Promise<string>((resolve) => {
      const img = new Image();
      img.onload = () => {
        const scale = Math.min(1, MAX_IMAGE_DIM / Math.max(img.width || 1, img.height || 1));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(rawUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.72));
      };
      img.onerror = () => resolve(rawUrl);
      img.src = rawUrl;
    });
    return { name: file.name, dataUrl: compressedUrl };
  }

  throw new Error('Only image (JPG, PNG, WebP) or PDF files are supported.');
}

export function AttachmentPreviewModal({
  file,
  onClose,
}: {
  file: AttachmentData | null;
  onClose: () => void;
}) {
  if (!file || typeof document === 'undefined') return null;
  const isPdf = file.dataUrl.startsWith('data:application/pdf');
  return createPortal(
    <div
      className="salary-modal-overlay"
      style={{ zIndex: 31000 }}
      onClick={onClose}
    >
      <article
        className="card measurement-form bom-template-modal"
        style={{ maxWidth: 820, width: '95vw', padding: 0, overflow: 'hidden' }}
        role="dialog"
        aria-modal="true"
        aria-label={file.name || 'Attachment Preview'}
        onClick={event => event.stopPropagation()}
      >
        <div
          className="form-title"
          style={{ margin: 0, padding: '14px 20px', borderBottom: '1px solid #e2e8f0' }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <FileText size={18} />
            <h3 style={{ margin: 0 }}>{file.name || 'Uploaded Document'}</h3>
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
            <a
              href={file.dataUrl}
              download={file.name || 'attachment'}
              className="outline"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                textDecoration: 'none',
                padding: '6px 12px',
              }}
            >
              <Download size={14} /> Download
            </a>
            <button type="button" className="outline" onClick={onClose}>
              <X size={15} /> Close
            </button>
          </div>
        </div>
        <div
          style={{
            padding: 16,
            maxHeight: '78vh',
            overflow: 'auto',
            display: 'flex',
            justifyContent: 'center',
            background: '#f8fafc',
          }}
        >
          {isPdf ? (
            <iframe
              src={file.dataUrl}
              title={file.name || 'PDF Preview'}
              style={{ width: '100%', height: '68vh', border: '1px solid #cbd5e1', borderRadius: 6 }}
            />
          ) : (
            <img
              src={file.dataUrl}
              alt={file.name || 'Attachment'}
              style={{ maxWidth: '100%', maxHeight: '70vh', objectFit: 'contain', borderRadius: 6 }}
            />
          )}
        </div>
      </article>
    </div>,
    document.body
  );
}
