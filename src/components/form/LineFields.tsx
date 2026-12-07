import React, { useId } from 'react';
import { ChevronDown, Search } from 'lucide-react';

interface BaseFieldProps {
  label?: string;
  error?: string;
  hint?: string;
  className?: string;
  id?: string;
}

interface LineInputProps
  extends BaseFieldProps,
    Omit<React.InputHTMLAttributes<HTMLInputElement>, 'id' | 'prefix'> {
  prefixText?: string;
  suffixText?: string;
  rightAlign?: boolean;
  mono?: boolean;
  inputSize?: 'md' | 'lg';
}

export const LineInput: React.FC<LineInputProps> = ({
  label,
  error,
  hint,
  className = '',
  id,
  prefixText,
  suffixText,
  rightAlign = false,
  mono = false,
  inputSize = 'md',
  ...props
}) => {
  const autoId = useId();
  const fieldId = id || autoId;

  return (
    <div className={`w-full ${className}`}>
      {label && (
        <label
          htmlFor={fieldId}
          className={`block font-medium text-[hsl(var(--muted-foreground))] ${
            inputSize === 'lg' ? 'text-sm mb-1.5' : 'text-xs mb-0.5'
          }`}
        >
          {label}
          {props.required && <span className="text-red-500 ml-0.5">*</span>}
        </label>
      )}
      <div className="relative flex items-center">
        {prefixText && (
          <span className="text-xs text-[hsl(var(--muted-foreground))] mr-1.5 select-none shrink-0 font-mono-num">
            {prefixText}
          </span>
        )}
        <input
          id={fieldId}
          aria-invalid={Boolean(error)}
          className={`field-line ${inputSize === 'lg' ? 'text-base py-3' : ''} ${
            rightAlign ? 'text-right' : ''
          } ${mono ? 'font-mono-num' : ''}`}
          {...props}
        />
        {suffixText && (
          <span className="text-xs text-[hsl(var(--muted-foreground))] ml-1.5 select-none shrink-0">
            {suffixText}
          </span>
        )}
      </div>
      {error ? (
        <p className="mt-1 text-xs text-red-600 dark:text-red-400">{error}</p>
      ) : hint ? (
        <p className="mt-1 text-xs text-[hsl(var(--muted-foreground))]">{hint}</p>
      ) : null}
    </div>
  );
};

interface LineTextareaProps
  extends BaseFieldProps,
    Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, 'id'> {}

export const LineTextarea: React.FC<LineTextareaProps> = ({
  label,
  error,
  hint,
  className = '',
  id,
  rows = 2,
  ...props
}) => {
  const autoId = useId();
  const fieldId = id || autoId;

  return (
    <div className={`w-full ${className}`}>
      {label && (
        <label
          htmlFor={fieldId}
          className="block text-xs font-medium text-[hsl(var(--muted-foreground))] mb-0.5"
        >
          {label}
          {props.required && <span className="text-red-500 ml-0.5">*</span>}
        </label>
      )}
      <textarea
        id={fieldId}
        rows={rows}
        aria-invalid={Boolean(error)}
        className="field-line resize-y min-h-[38px]"
        {...props}
      />
      {error ? (
        <p className="mt-1 text-xs text-red-600 dark:text-red-400">{error}</p>
      ) : hint ? (
        <p className="mt-1 text-xs text-[hsl(var(--muted-foreground))]">{hint}</p>
      ) : null}
    </div>
  );
};

interface LineSelectOption {
  value: string;
  label: string;
}

interface LineSelectProps
  extends BaseFieldProps,
    Omit<React.SelectHTMLAttributes<HTMLSelectElement>, 'id'> {
  options: LineSelectOption[];
  placeholder?: string;
}

export const LineSelect: React.FC<LineSelectProps> = ({
  label,
  error,
  hint,
  className = '',
  id,
  options,
  placeholder,
  ...props
}) => {
  const autoId = useId();
  const fieldId = id || autoId;

  return (
    <div className={`w-full ${className}`}>
      {label && (
        <label
          htmlFor={fieldId}
          className="block text-xs font-medium text-[hsl(var(--muted-foreground))] mb-0.5"
        >
          {label}
          {props.required && <span className="text-red-500 ml-0.5">*</span>}
        </label>
      )}
      <div className="relative">
        <select
          id={fieldId}
          aria-invalid={Boolean(error)}
          className="field-line appearance-none pr-6 cursor-pointer bg-transparent dark:[color-scheme:dark]"
          {...props}
        >
          {placeholder && <option value="">{placeholder}</option>}
          {options.map((opt) => (
            <option
              key={opt.value}
              value={opt.value}
              className="bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-100"
            >
              {opt.label}
            </option>
          ))}
        </select>
        <ChevronDown
          className="w-4 h-4 text-[hsl(var(--muted-foreground))] pointer-events-none absolute right-0 top-1/2 -translate-y-1/2"
          aria-hidden="true"
        />
      </div>
      {error ? (
        <p className="mt-1 text-xs text-red-600 dark:text-red-400">{error}</p>
      ) : hint ? (
        <p className="mt-1 text-xs text-[hsl(var(--muted-foreground))]">{hint}</p>
      ) : null}
    </div>
  );
};

interface LineSearchProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  ariaLabel?: string;
  className?: string;
}

export const LineSearch: React.FC<LineSearchProps> = ({
  value,
  onChange,
  placeholder = 'Search...',
  ariaLabel = 'Search',
  className = '',
}) => {
  return (
    <div className={`relative flex items-center ${className}`}>
      <Search
        className="w-4 h-4 text-[hsl(var(--muted-foreground))] mr-2 shrink-0"
        aria-hidden="true"
      />
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        aria-label={ariaLabel}
        className="field-line"
      />
    </div>
  );
};
