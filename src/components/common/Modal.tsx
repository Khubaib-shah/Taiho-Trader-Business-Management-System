import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import { motion } from 'motion/react';

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  footer?: React.ReactNode;
  maxWidth?: 'sm' | 'md' | 'lg' | 'xl' | '2xl' | '3xl' | '4xl' | '5xl';
}

export const Modal: React.FC<ModalProps> = ({
  isOpen,
  onClose,
  title,
  subtitle,
  children,
  footer,
  maxWidth = 'md',
}) => {
  useEffect(() => {
    if (!isOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  const widthClasses = {
    sm: 'sm:max-w-md',
    md: 'sm:max-w-xl',
    lg: 'sm:max-w-3xl',
    xl: 'sm:max-w-4xl',
    '2xl': 'sm:max-w-5xl',
    '3xl': 'sm:max-w-3xl',
    '4xl': 'sm:max-w-4xl',
    '5xl': 'sm:max-w-5xl',
  };

  if (!isOpen) return null;

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.2 }}
      className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
      onClick={onClose}
    >
      <motion.div
        initial={{ opacity: 0, y: 24, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ type: 'spring', stiffness: 420, damping: 30, mass: 0.8 }}
        onClick={(e) => e.stopPropagation()}
        className={`bg-white dark:bg-[#181B1F] rounded-t-[24px] sm:rounded-[22px] border border-[#E3E6E8] dark:border-[#2A2F35] shadow-[0_12px_40px_rgba(20,22,26,0.22)] w-full max-w-full ${widthClasses[maxWidth]} max-h-[92vh] sm:max-h-[90vh] flex flex-col overflow-hidden`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-title"
      >
        {/* Mobile drag handle indicator */}
        <div className="sm:hidden w-10 h-1 rounded-full bg-[#D7DBDF] dark:bg-[#373E47] mx-auto mt-2.5 mb-0.5 shrink-0" />

        {/* Sticky Header */}
        <div className="px-5 py-4 border-b border-[#E3E6E8] dark:border-[#2A2F35] flex items-center justify-between gap-3 bg-[#F3F5F6]/70 dark:bg-[#1F2328]/70 shrink-0">
          <div className="min-w-0">
            <h3
              id="modal-title"
              className="text-base font-extrabold text-[#14161A] dark:text-[#F2F4F5] tracking-tight truncate"
            >
              {title}
            </h3>
            {subtitle && (
              <p className="text-xs text-[#636B76] dark:text-[#8A929C] mt-0.5 line-clamp-2">
                {subtitle}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="w-9 h-9 flex items-center justify-center text-[#636B76] dark:text-[#8A929C] hover:text-[#14161A] dark:hover:text-white rounded-full hover:bg-black/5 dark:hover:bg-white/5 transition shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="px-5 py-4 overflow-y-auto overflow-x-hidden flex-1 min-w-0 text-[#14161A] dark:text-[#F2F4F5]">
          {children}
        </div>

        {/* Optional Footer */}
        {footer && (
          <div className="px-5 py-3.5 border-t border-[#E3E6E8] dark:border-[#2A2F35] bg-[#F8F9FA] dark:bg-[#14171B] flex flex-wrap items-center justify-end gap-2 shrink-0">
            {footer}
          </div>
        )}
      </motion.div>
    </motion.div>
  );
};
