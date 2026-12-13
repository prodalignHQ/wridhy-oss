/** File type of an uploaded statement, from its name: "PDF", "CSV", "XLS" or "XLSX". */
export function statementFileType(fileName?: string | null): string | null {
  return fileName?.match(/\.(pdf|csv|xlsx?)$/i)?.[1].toUpperCase() ?? null
}
