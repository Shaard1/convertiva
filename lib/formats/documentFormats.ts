export type DocumentFormat =
  | "ABW"
  | "DJVU"
  | "DOC"
  | "DOCM"
  | "DOCX"
  | "DOT"
  | "DOTX"
  | "HTML"
  | "HWP"
  | "HWPX"
  | "LWP"
  | "MD"
  | "ODT"
  | "PAGES"
  | "PDF"
  | "RST"
  | "RTF"
  | "SDW"
  | "TEX"
  | "TXT"
  | "WPD"
  | "WPS"
  | "ZABW";

export const documentFormats: DocumentFormat[] = ["PDF", "DOCX", "ODT", "RTF", "TXT"];
export const documentFormatCategories = [{ label: "Documents", formats: documentFormats }];
export const supportedDocumentAccept = ".doc,.docx,.odt,.rtf,.txt";
