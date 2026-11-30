import React, { useEffect, useRef } from 'react';
import { Download, FileText, Printer, X } from 'lucide-react';
import { motion } from 'motion/react';
import { PrintableDocument } from '../../utils/documentPdf.ts';

interface DocumentPreviewModalProps {
  doc: PrintableDocument | null;
  onClose: () => void;
}

const DOC_TYPE_LABELS: Record<PrintableDocument['docType'], string> = {
  QUOTATION: 'Official Quotation',
  INVOICE: 'Commercial Invoice',
  PAYMENT_RECEIPT: 'Payment Receipt',
  SALES_ORDER: 'Sales Order Confirmation',
  PURCHASE_ORDER: 'Supplier Purchase Order',
  DELIVERY_CHALLAN: 'Delivery & Dispatch Challan',
  SERVICE_REPORT: 'Technical Service Report',
};

export const DocumentPreviewModal: React.FC<DocumentPreviewModalProps> = ({ doc, onClose }) => {
  const iframeRef = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    if (!doc) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [doc, onClose]);

  if (!doc) return null;

  const handlePrint = () => {
    const win = iframeRef.current?.contentWindow;
    if (win) {
      win.focus();
      win.print();
    }
  };

  const handleDownload = () => {
    const blob = new Blob([doc.html], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = doc.fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.14 }}
      className="fixed inset-0 z-50 bg-[#0F1113]/65 backdrop-blur-xs flex items-center justify-center p-2 sm:p-5"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, y: 14, scale: 0.985 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[980px] h-[92dvh] sm:h-[90dvh] rounded-[18px] bg-white dark:bg-[#181B1F] border border-[#E3E6E8] dark:border-[#2A2F35] shadow-2xl flex flex-col overflow-hidden"
        role="dialog"
        aria-modal="true"
        aria-labelledby="doc-preview-title"
      >
        {/* Single-row Studio Toolbar */}
        <div className="px-3.5 sm:px-6 py-3 sm:py-3.5 border-b border-[#E3E6E8] dark:border-[#2A2F35] bg-white dark:bg-[#181B1F] flex items-center justify-between gap-2.5 sm:gap-4 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="hidden sm:flex w-9 h-9 rounded-[10px] bg-[#17807D]/10 dark:bg-[#17807D]/20 text-[#17807D] dark:text-[#66D1CD] items-center justify-center shrink-0">
              <FileText className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h3
                id="doc-preview-title"
                className="text-xs sm:text-sm font-bold text-[#14161A] dark:text-[#F2F4F5] tracking-tight truncate"
              >
                {doc.title}
              </h3>
              <p className="text-[11px] sm:text-xs text-[#636B76] dark:text-[#8A929C] truncate">
                {DOC_TYPE_LABELS[doc.docType]} · A4 Print Ready
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={handleDownload}
              aria-label="Download document"
              className="h-9 px-2.5 sm:px-3.5 rounded-[10px] border border-[#D8DDE2] dark:border-[#2F353D] bg-white dark:bg-[#1F2328] hover:bg-[#F3F5F6] dark:hover:bg-[#272C33] text-xs font-semibold text-[#14161A] dark:text-[#F2F4F5] flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Download</span>
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="h-9 px-3 sm:px-4 rounded-[10px] bg-[#D4F56B] hover:bg-[#C7EC52] text-xs font-bold text-[#14161A] flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer shadow-xs"
            >
              <Printer className="w-3.5 h-3.5" />
              <span className="sm:hidden">PDF</span>
              <span className="hidden sm:inline">Print / Save PDF</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close document preview"
              className="w-9 h-9 rounded-[10px] flex items-center justify-center text-[#636B76] dark:text-[#8A929C] hover:text-[#14161A] dark:hover:text-white hover:bg-[#F3F5F6] dark:hover:bg-[#252A30] transition-colors shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Neutral Paper Desk Canvas */}
        <div className="flex-1 min-h-0 bg-[#E9EDF0] dark:bg-[#101215] p-2.5 sm:p-6 overflow-hidden flex justify-center">
          <div className="w-full max-w-[850px] h-full rounded-[10px] bg-white shadow-[0_14px_38px_rgba(15,23,42,0.12)] ring-1 ring-black/6 overflow-hidden">
            <iframe
              ref={iframeRef}
              title={doc.title}
              srcDoc={doc.html}
              sandbox="allow-modals allow-same-origin"
              className="w-full h-full border-0 bg-white block"
            />
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
};
