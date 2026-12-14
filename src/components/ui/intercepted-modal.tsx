'use client';

import BackButton from '@/components/back-button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { useRouter } from 'next/navigation';
import {
  createContext,
  ReactNode,
  useCallback,
  useContext,
  useEffect,
  useState,
} from 'react';

interface InterceptedModalProps {
  title: string | (() => string);
  /** Shown and read under the title; most modals have none (the redesign drops subtitles). */
  description?: string | (() => string);
  children: ReactNode; // Previously used a render prop (function as children), but due to RSC limitations (functions can't cross the server/client boundary), a context-based pattern is now used.
  className?: string;
  onClose?: () => void;
  maxWidth?: 'sm' | 'md' | 'lg' | 'xl';
}

interface ModalErrorBoundaryProps {
  children: ReactNode;
  fallback?: ReactNode;
}

function ModalErrorBoundary({ children, fallback }: ModalErrorBoundaryProps) {
  const [hasError, setHasError] = useState(false);

  useEffect(() => {
    const handleError = (event: ErrorEvent) => {
      // Log error for debugging
      if (typeof window !== 'undefined' && window.console) {
        window.console.error('Modal Error:', event.error);
      }
      setHasError(true);
    };

    window.addEventListener('error', handleError);
    return () => window.removeEventListener('error', handleError);
  }, []);

  if (hasError) {
    return (
      fallback || (
        <div className="flex items-center justify-center p-8">
          <div className="text-center">
            <p className="mb-2 text-destructive">
              Something went wrong with the modal.
            </p>
            <BackButton label="Go Back" />
          </div>
        </div>
      )
    );
  }

  return <>{children}</>;
}

const InterceptedModalContext = createContext<{
  onClose: () => void;
  /** Replaces the dialog's title, as the "+" form's toggle does. */
  setTitle: (title: string) => void;
} | null>(null);

export function useInterceptedModal() {
  return useContext(InterceptedModalContext);
}

export default function InterceptedModal({
  title,
  description,
  children,
  onClose,
}: InterceptedModalProps) {
  const router = useRouter();
  const [isMounted, setIsMounted] = useState(false);
  const [open, setOpen] = useState(true);
  const [titleFromForm, setTitle] = useState<string | null>(null);

  useEffect(() => {
    setIsMounted(true);
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => setOpen(true), 10);
    return () => clearTimeout(timer);
  }, []);

  const handleOpenChange = useCallback(
    (isOpen: boolean) => {
      if (!isOpen) {
        setOpen(false);
        onClose?.();
        router.back();
      }
    },
    [router, onClose]
  );

  const handleClose = useCallback(() => {
    handleOpenChange(false);
  }, [handleOpenChange]);

  const resolvedTitle =
    titleFromForm ?? (typeof title === 'function' ? title() : title);
  const resolvedDescription =
    typeof description === 'function' ? description() : description;

  if (!isMounted) return null;

  return (
    <ModalErrorBoundary>
      <Dialog
        open={open}
        onOpenChange={handleOpenChange}
      >
        {/* DialogContent caps its height at the screen; the form scrolls
            inside it while the header stays. The body itself is clipped, and
            the scrolling div is `relative`: Radix Select's hidden native
            select is absolute, and with the box as its containing block it
            stuck out a few pixels on short screens, so the whole form could
            jiggle (issue 222). */}
        <DialogContent
          bodyClassName="grid-rows-[auto_minmax(0,1fr)] overflow-hidden"
          // No description: tell Radix so, rather than read the title twice.
          {...(resolvedDescription ? {} : { 'aria-describedby': undefined })}
        >
          <DialogHeader className="pb-4 text-left">
            <DialogTitle className="text-lg sm:text-xl">
              {resolvedTitle}
            </DialogTitle>
            {resolvedDescription && (
              <DialogDescription className="text-sm sm:text-base">
                {resolvedDescription}
              </DialogDescription>
            )}
          </DialogHeader>
          <InterceptedModalContext.Provider
            value={{ onClose: handleClose, setTitle }}
          >
            <div className="relative overflow-y-auto">{children}</div>
          </InterceptedModalContext.Provider>
        </DialogContent>
      </Dialog>
    </ModalErrorBoundary>
  );
}
