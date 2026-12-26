import React from 'react';

interface ButtonDeleteProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
    icon?: string;
}

export const ButtonDelete: React.FC<ButtonDeleteProps> = ({ className = '', icon = 'remove', ...props }) => {
    return (
        <button
            aria-label="Remover"
            type="button"
            className={`
                group
                w-[45px] h-[45px]
                min-w-[45px] min-h-[45px]
                max-w-[45px] max-h-[45px]
                shrink-0
                flex items-center justify-center 
                rounded-xl 
                bg-danger text-on-danger hover:brightness-90
                transition-all duration-200
                active:scale-95
                overflow-hidden
                ${className}
            `}
            {...props}
        >
            <span className="material-symbols-outlined text-xl font-bold">
                {icon}
            </span>
        </button>
    );
};
