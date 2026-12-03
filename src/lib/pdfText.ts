type PdfJsModule = {
  GlobalWorkerOptions: { workerSrc: string };
  getDocument: (input: { data: ArrayBuffer }) => { promise: Promise<PdfDocument> };
};

type PdfDocument = {
  numPages: number;
  getPage: (page: number) => Promise<{ getTextContent: () => Promise<{ items: Array<{ str?: string }> }> }>;
};

const CDN = "https://cdn.jsdelivr.net/npm/pdfjs-dist@4";

export const pdfText = async (file: File): Promise<string> => {
  const isPdf = file.type === "application/pdf" || /\.pdf$/i.test(file.name);
  if (!isPdf) return (await file.text()).trim();

  let pdfjs: PdfJsModule;
  try {
    const dynamicImport = new Function("url", "return import(url)") as (url: string) => Promise<PdfJsModule>;
    pdfjs = await dynamicImport(CDN + "/build/pdf.min.mjs");
  } catch {
    throw new Error("PDF reading needs the internet the first time. You can paste the text instead.");
  }

  pdfjs.GlobalWorkerOptions.workerSrc = CDN + "/build/pdf.worker.min.mjs";
  const data = await file.arrayBuffer();
  const document = await pdfjs.getDocument({ data }).promise;
  const pages: string[] = [];

  for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber++) {
    const page = await document.getPage(pageNumber);
    const content = await page.getTextContent();
    pages.push(content.items.map((item) => item.str ?? "").join(" "));
  }

  const text = pages
    .join("\n\n")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  if (!text) {
    throw new Error("This PDF has no selectable text (it may be a scan). Paste the text instead.");
  }
  return text;
};
