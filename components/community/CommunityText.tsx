import React from 'react';
import type { CommunityMention } from '../../types/community';
import { splitMentions } from '../../utils/communityRules';

/** Texto puro (nunca HTML), com as menções levando ao perfil. */
export const CommunityText: React.FC<{ body: string; mentions: CommunityMention[]; onOpenProfile(userId: string): void }> = ({ body, mentions, onOpenProfile }) => (
    <p className="whitespace-pre-wrap break-words text-body text-fg">
        {splitMentions(body, mentions).map((part, index) => (part.userId ? (
            <button
                key={index}
                type="button"
                onClick={() => onOpenProfile(part.userId!)}
                className="rounded font-semibold text-brand focus:outline-none focus-visible:ring-2 focus-visible:ring-brand/40"
            >
                {part.text}
            </button>
        ) : <React.Fragment key={index}>{part.text}</React.Fragment>))}
    </p>
);
