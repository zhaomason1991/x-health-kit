import React from 'react';
import * as AccordionPrimitive from '@radix-ui/react-accordion';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import * as PopoverPrimitive from '@radix-ui/react-popover';
import * as TabsPrimitive from '@radix-ui/react-tabs';
import { cva, type VariantProps } from 'class-variance-authority';
import { clsx, type ClassValue } from 'clsx';
import { ChevronDown, CircleHelp, X } from 'lucide-react';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]): string {
  return twMerge(clsx(inputs));
}

/* ==================== PRECISION DUAL-RING STATUS BEACON ==================== */
export const StatusBeacon: React.FC<{
  tone: 'ok' | 'warn' | 'risk' | 'neutral';
  className?: string;
}> = ({ tone, className }) => (
  <span aria-hidden="true" className={cn('inline-flex items-center justify-center w-4 h-4 shrink-0', className)}>
    <span
      className={cn(
        'status-beacon',
        tone === 'risk'
          ? 'status-beacon-risk'
          : tone === 'warn'
            ? 'status-beacon-warn'
            : tone === 'ok'
              ? 'status-beacon-ok'
              : 'status-beacon-neutral'
      )}
    />
  </span>
);

/* ==================== TACTILE HARDWARE BUTTON (4px Grid & >=36px H5 Touch) ==================== */
const buttonVariants = cva(
  'press-scale inline-flex items-center justify-center gap-1.5 font-medium cursor-pointer select-none whitespace-nowrap disabled:opacity-50 disabled:pointer-events-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]',
  {
    variants: {
      variant: {
        primary: 'btn-tactile-primary',
        outline: 'btn-tactile-outline hover-surface',
        subtle:
          'bg-[var(--bg-muted)] text-[var(--text-primary)] shadow-[inset_0_0_0_1px_var(--border-subtle)] hover-surface',
        ghost:
          'bg-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover-surface',
      },
      size: {
        xs: 'h-9 sm:h-7 px-2.5 text-xs rounded-lg',
        sm: 'h-9 px-3.5 text-xs rounded-[10px]',
        md: 'h-10 px-4 text-sm rounded-xl',
        icon: 'h-9 w-9 sm:h-8 sm:w-8 rounded-[10px]',
      },
    },
    defaultVariants: {
      variant: 'outline',
      size: 'sm',
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, type = 'button', ...props }, ref) => (
    <button ref={ref} type={type} className={cn(buttonVariants({ variant, size }), className)} {...props} />
  )
);
Button.displayName = 'Button';

/* ==================== BADGE (Sans-Serif Tabular, Zero Loose Code Monospace) ==================== */
const badgeVariants = cva(
  'inline-flex items-center gap-1.5 px-2.5 py-0.5 text-xs font-tabular font-medium rounded-full leading-snug',
  {
    variants: {
      tone: {
        ok: 'badge-ok',
        warn: 'badge-warn',
        risk: 'badge-risk',
        ink: 'bg-[var(--accent-ink)] text-[var(--accent-ink-fg)]',
        neutral:
          'bg-[var(--bg-muted)] text-[var(--text-secondary)] shadow-[inset_0_0_0_1px_var(--border-subtle)]',
      },
    },
    defaultVariants: {
      tone: 'neutral',
    },
  }
);

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement>, VariantProps<typeof badgeVariants> {}

export const Badge: React.FC<BadgeProps> = ({ className, tone, ...props }) => (
  <span className={cn(badgeVariants({ tone }), className)} {...props} />
);

/* ==================== CONCENTRIC SEGMENTED TABS (12px - 4px = 8px) ==================== */
export const Tabs = TabsPrimitive.Root;

export const TabsList = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.List>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.List>
>(({ className, ...props }, ref) => (
  <TabsPrimitive.List
    ref={ref}
    className={cn('inline-flex items-center p-1 rounded-[12px] inset-groove', className)}
    {...props}
  />
));
TabsList.displayName = TabsPrimitive.List.displayName;

export const TabsTrigger = React.forwardRef<
  React.ElementRef<typeof TabsPrimitive.Trigger>,
  React.ComponentPropsWithoutRef<typeof TabsPrimitive.Trigger>
>(({ className, ...props }, ref) => (
  <TabsPrimitive.Trigger
    ref={ref}
    className={cn(
      'press-scale h-8 px-4 inline-flex items-center justify-center text-xs sm:text-sm font-medium rounded-[8px] cursor-pointer select-none whitespace-nowrap text-[var(--text-secondary)] hover:text-[var(--text-primary)] data-[state=active]:bg-[var(--bg-subcard)] data-[state=active]:text-[var(--text-primary)] data-[state=active]:shadow-[var(--shadow-control)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)]',
      className
    )}
    {...props}
  />
));
TabsTrigger.displayName = TabsPrimitive.Trigger.displayName;

export const TabsContent = TabsPrimitive.Content;

/* ==================== TOUCH-SAFE FLOATING POPOVER (36x36px Hit Target) ==================== */
export const Popover = PopoverPrimitive.Root;
export const PopoverTrigger = PopoverPrimitive.Trigger;

export const PopoverContent = React.forwardRef<
  React.ElementRef<typeof PopoverPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof PopoverPrimitive.Content>
>(({ className, align = 'center', sideOffset = 8, collisionPadding = 16, ...props }, ref) => (
  <PopoverPrimitive.Portal>
    <PopoverPrimitive.Content
      ref={ref}
      align={align}
      sideOffset={sideOffset}
      collisionPadding={collisionPadding}
      className={cn(
        'z-50 w-80 max-w-[calc(100vw-2rem)] surface-float p-4 text-xs text-[var(--text-secondary)] leading-relaxed focus:outline-none no-print',
        className
      )}
      {...props}
    />
  </PopoverPrimitive.Portal>
));
PopoverContent.displayName = PopoverPrimitive.Content.displayName;

export const InfoPopover: React.FC<{
  label: string;
  triggerText?: string;
  title?: string;
  children: React.ReactNode;
}> = ({ label, triggerText, title, children }) => (
  <Popover>
    <PopoverTrigger asChild>
      {triggerText ? (
        <button
          type="button"
          aria-label={label}
          className="press-scale inline-flex items-center gap-1 py-1 px-2 rounded-lg text-xs font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover-surface cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] no-print"
        >
          <CircleHelp className="w-3.5 h-3.5 shrink-0" />
          <span>{triggerText}</span>
        </button>
      ) : (
        <button
          type="button"
          aria-label={label}
          className="press-scale inline-flex items-center justify-center w-9 h-9 sm:w-8 sm:h-8 -my-1.5 rounded-lg text-[var(--text-muted)] hover:text-[var(--text-primary)] hover-surface cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ring-focus)] no-print"
        >
          <CircleHelp className="w-3.5 h-3.5" />
        </button>
      )}
    </PopoverTrigger>
    <PopoverContent>
      {title && <div className="font-semibold text-[var(--text-primary)] mb-1.5">{title}</div>}
      <div className="space-y-2">{children}</div>
    </PopoverContent>
  </Popover>
);

/* ==================== RADIX ACCORDION (forceMount Print-Safe) ==================== */
export const Accordion = AccordionPrimitive.Root;

export const AccordionItem = React.forwardRef<
  React.ElementRef<typeof AccordionPrimitive.Item>,
  React.ComponentPropsWithoutRef<typeof AccordionPrimitive.Item>
>(({ className, ...props }, ref) => (
  <AccordionPrimitive.Item
    ref={ref}
    className={cn('border-b border-[var(--border-subtle)] last:border-b-0', className)}
    {...props}
  />
));
AccordionItem.displayName = 'AccordionItem';

export const AccordionTrigger = React.forwardRef<
  React.ElementRef<typeof AccordionPrimitive.Trigger>,
  React.ComponentPropsWithoutRef<typeof AccordionPrimitive.Trigger>
>(({ className, children, ...props }, ref) => (
  <AccordionPrimitive.Header className="flex">
    <AccordionPrimitive.Trigger
      ref={ref}
      className={cn(
        'flex flex-1 items-center justify-between py-3.5 text-left text-xs sm:text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] cursor-pointer group transition-colors',
        className
      )}
      {...props}
    >
      {children}
      <ChevronDown className="h-4 w-4 shrink-0 text-[var(--text-muted)] transition-transform duration-200 group-data-[state=open]:rotate-180 no-print" />
    </AccordionPrimitive.Trigger>
  </AccordionPrimitive.Header>
));
AccordionTrigger.displayName = AccordionPrimitive.Trigger.displayName;

export const AccordionContent = React.forwardRef<
  React.ElementRef<typeof AccordionPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof AccordionPrimitive.Content>
>(({ className, children, ...props }, ref) => (
  <AccordionPrimitive.Content
    ref={ref}
    forceMount
    data-radix-accordion-content=""
    className={cn('overflow-hidden text-xs data-[state=closed]:hidden print:!block', className)}
    {...props}
  >
    <div className="pb-5 pt-1">{children}</div>
  </AccordionPrimitive.Content>
));
AccordionContent.displayName = AccordionPrimitive.Content.displayName;

/* ==================== RADIX DIALOG ==================== */
export const Dialog = DialogPrimitive.Root;
export const DialogPortal = DialogPrimitive.Portal;

export const DialogContent = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content> & { onCloseClick?: () => void; closeLabel?: string }
>(({ className, children, onCloseClick, closeLabel = 'Close', ...props }, ref) => (
  <DialogPortal>
    <DialogPrimitive.Overlay className="fixed inset-0 z-50 bg-black/45 backdrop-blur-[3px] no-print" />
    <DialogPrimitive.Content
      ref={ref}
      className={cn(
        'fixed left-1/2 top-1/2 z-50 w-[calc(100%-2rem)] max-w-2xl -translate-x-1/2 -translate-y-1/2 surface-float p-5 sm:p-6 max-h-[88dvh] flex flex-col gap-4 focus:outline-none no-print',
        className
      )}
      {...props}
    >
      {children}
      {onCloseClick && (
        <DialogPrimitive.Close
          onClick={onCloseClick}
          aria-label={closeLabel}
          className="press-scale absolute right-3.5 top-3.5 h-9 w-9 inline-flex items-center justify-center rounded-xl text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover-surface cursor-pointer"
        >
          <X className="h-4 w-4" />
        </DialogPrimitive.Close>
      )}
    </DialogPrimitive.Content>
  </DialogPortal>
));
DialogContent.displayName = DialogPrimitive.Content.displayName;

export const DialogTitle = DialogPrimitive.Title;
export const DialogDescription = DialogPrimitive.Description;
