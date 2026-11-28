/** Substituto de `@react-pdf/renderer` nos testes: os documentos viram elementos simples. */
import React from 'react';

const box = ({ children, render }: any) => (
    <div>{render ? render({ pageNumber: 1, totalPages: 1 }) : children}</div>
);

export const Document = box;
export const Page = box;
export const View = box;
export const Text = box;
export const Link = box;
export const Image = () => null;
export const Svg = () => null;
export const Path = () => null;
export const StyleSheet = { create: <T,>(styles: T) => styles };
export const Font = { register: () => {}, registerHyphenationCallback: () => {}, registerEmojiSource: () => {} };
