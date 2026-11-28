export type IgComment = {
  id: string;
  username: string;
  text: string;
  timestamp?: string;
  likeCount?: number;
  isReply?: boolean;
  parentId?: string;
};

export type PostInfo = {
  id: string;
  permalink?: string;
  caption?: string;
  commentsCount?: number;
  mediaType?: string;
  thumbnail?: string;
  username?: string;
  timestamp?: string;
};

export type KeywordMode = "any" | "all";

export type Rules = {
  alternates: number; // 0..5
  uniqueUsers: boolean; // 1 chance por usuario
  dedupeText: boolean; // comentarios repetidos del mismo usuario cuentan 1 vez
  includeReplies: boolean;
  keywords: string[];
  keywordMode: KeywordMode;
  excludeWords: string[];
  minMentions: number;
  excludeUsers: string[];
};

export type ExcludeReason =
  | "reply"
  | "excludedUser"
  | "keyword"
  | "excludedWord"
  | "mentions"
  | "duplicateText"
  | "duplicateUser";

export const REASON_LABEL: Record<ExcludeReason, string> = {
  reply: "Es una respuesta",
  excludedUser: "Cuenta excluida",
  keyword: "No incluye la respuesta / palabras",
  excludedWord: "Incluye palabra excluida",
  mentions: "Menciones insuficientes",
  duplicateText: "Comentario repetido",
  duplicateUser: "Usuario duplicado",
};

export type DrawResult = {
  id: string;
  date: string;
  permalink?: string;
  postUser?: string;
  validCount: number;
  totalCount: number;
  winners: IgComment[]; // [0] = ganador, resto = suplentes en orden
};
