"use client";

import {
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from "react";
import {
  AlertCircle,
  Camera,
  FileText,
  Images,
  UploadCloud,
  X,
} from "lucide-react";

import styles from "./FileUpload.module.css";

interface FileUploadProps {
  id?: string;
  name?: string;
  label?: string;
  description?: string;
  accept?: string;
  multiple?: boolean;
  disabled?: boolean;
  maxSizeMB?: number;
  /*
   * Sobrescreve o texto padrão "Limite de X MB por arquivo" — útil
   * quando `maxSizeMB` é só um valor técnico interno (ex: um teto
   * bem alto pra simular "sem limite") e mostrar o número não faz
   * sentido pro usuário.
   */
  limiteTexto?: string;
  /*
   * Botão extra "Fotos e vídeos da galeria", só em tela de toque (CSS
   * pointer: coarse). No Android, o campo sem `accept` abre o gerenciador
   * de arquivos; dele até a Galeria/Fotos o pedido de "vários" se perde e
   * o app só deixa escolher um. Com accept só de imagem/vídeo o Chrome abre
   * direto o seletor de fotos do sistema, que marca vários com um toque
   * cada. No iPhone abre a Fototeca, também com vários. Exige `multiple`.
   */
  botaoGaleria?: boolean;
  /*
   * Botão "Tirar foto", só em tela de toque: abre direto a câmera traseira
   * (capture="environment") -- no celular o mais comum é fotografar o
   * equipamento ou a tela com erro. A foto entra na mesma lista de arquivos.
   */
  botaoCamera?: boolean;
  files?: File[];
  hasError?: boolean;
  onFilesChange?: (files: File[]) => void;
  className?: string;
}

function formatFileSize(bytes: number) {
  if (bytes === 0) {
    return "0 KB";
  }

  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }

  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function fileMatchesAccept(file: File, accept?: string) {
  if (!accept) {
    return true;
  }

  const acceptedTypes = accept
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);

  return acceptedTypes.some((acceptedType) => {
    if (acceptedType.startsWith(".")) {
      return file.name
        .toLowerCase()
        .endsWith(acceptedType);
    }

    if (acceptedType.endsWith("/*")) {
      const category = acceptedType.replace("/*", "");

      return file.type
        .toLowerCase()
        .startsWith(`${category}/`);
    }

    return file.type.toLowerCase() === acceptedType;
  });
}

function removeDuplicates(files: File[]) {
  return files.filter(
    (file, index, collection) =>
      collection.findIndex(
        (currentFile) =>
          currentFile.name === file.name &&
          currentFile.size === file.size &&
          currentFile.lastModified === file.lastModified
      ) === index
  );
}

export function FileUpload({
  id = "file-upload",
  name = "files",
  label = "Selecionar arquivos",
  description = "Arraste os arquivos para esta área ou clique para procurar.",
  accept,
  multiple = false,
  disabled = false,
  maxSizeMB = 10,
  limiteTexto,
  botaoGaleria = false,
  botaoCamera = false,
  files,
  hasError = false,
  onFilesChange,
  className = "",
}: FileUploadProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const galeriaRef = useRef<HTMLInputElement>(null);
  const cameraRef = useRef<HTMLInputElement>(null);
  const mostrarGaleria = botaoGaleria && multiple;
  const comBotoesToque = mostrarGaleria || botaoCamera;

  const [internalFiles, setInternalFiles] =
    useState<File[]>([]);

  const [dragging, setDragging] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  const controlled = files !== undefined;

  const selectedFiles = controlled
    ? files
    : internalFiles;

  const maxSizeBytes = maxSizeMB * 1024 * 1024;

  function updateFiles(nextFiles: File[]) {
    if (!controlled) {
      setInternalFiles(nextFiles);
    }

    onFilesChange?.(nextFiles);
  }

  function processFiles(incomingFiles: File[]) {
    setErrorMessage("");

    const validFiles: File[] = [];
    const errors: string[] = [];

    incomingFiles.forEach((file) => {
      if (!fileMatchesAccept(file, accept)) {
        errors.push(
          `${file.name}: formato não permitido.`
        );

        return;
      }

      if (file.size > maxSizeBytes) {
        errors.push(
          `${file.name}: excede o limite de ${maxSizeMB} MB.`
        );

        return;
      }

      validFiles.push(file);
    });

    if (errors.length > 0) {
      setErrorMessage(errors.join(" "));
    }

    if (validFiles.length === 0) {
      return;
    }

    const nextFiles = multiple
      ? removeDuplicates([
          ...selectedFiles,
          ...validFiles,
        ])
      : [validFiles[0]];

    updateFiles(nextFiles);
  }

  function handleInputChange(
    event: ChangeEvent<HTMLInputElement>
  ) {
    const incomingFiles = Array.from(
      event.target.files ?? []
    );

    processFiles(incomingFiles);

    event.target.value = "";
  }

  function handleDragOver(
    event: DragEvent<HTMLDivElement>
  ) {
    event.preventDefault();

    if (!disabled) {
      setDragging(true);
    }
  }

  function handleDragLeave(
    event: DragEvent<HTMLDivElement>
  ) {
    event.preventDefault();
    setDragging(false);
  }

  function handleDrop(
    event: DragEvent<HTMLDivElement>
  ) {
    event.preventDefault();
    setDragging(false);

    if (disabled) {
      return;
    }

    processFiles(
      Array.from(event.dataTransfer.files)
    );
  }

  function removeFile(indexToRemove: number) {
    const nextFiles = selectedFiles.filter(
      (_, index) => index !== indexToRemove
    );

    updateFiles(nextFiles);
    setErrorMessage("");
  }

  const uploadClassName = [
    styles.upload,
    dragging ? styles.dragging : "",
    hasError || errorMessage ? styles.error : "",
    disabled ? styles.disabled : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={styles.wrapper}>
      <div
        className={uploadClassName}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
      >
        <input
          ref={inputRef}
          id={id}
          name={name}
          type="file"
          accept={accept}
          multiple={multiple}
          disabled={disabled}
          className={styles.input}
          onChange={handleInputChange}
        />

        <button
          type="button"
          className={`${styles.selectButton} ${comBotoesToque ? styles.selectButtonSoMouse : ""}`}
          disabled={disabled}
          onClick={() => inputRef.current?.click()}
        >
          <span
            className={styles.uploadIcon}
            aria-hidden="true"
          >
            <UploadCloud />
          </span>

          <span className={styles.uploadContent}>
            <strong className={styles.label}>
              {label}
            </strong>

            <span className={styles.description}>
              {description}
            </span>

            <span className={styles.rules}>
              {limiteTexto ?? `Limite de ${maxSizeMB} MB por arquivo`}
            </span>
          </span>
        </button>

        {/*
          Tela de toque (com câmera/galeria ligadas): no lugar do "arraste
          aqui", um card só com três botões iguais -- Arquivos, Câmera e
          Galeria. No computador isto fica escondido.
        */}
        {comBotoesToque && (
          <div className={styles.toque}>
            <div className={styles.botoesToque}>
              <button
                type="button"
                className={styles.botaoToque}
                disabled={disabled}
                onClick={() => inputRef.current?.click()}
              >
                <UploadCloud aria-hidden="true" />
                <span>Arquivos</span>
              </button>

              {botaoCamera && (
                <>
                  <input
                    ref={cameraRef}
                    id={`${id}-camera`}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    disabled={disabled}
                    className={styles.input}
                    tabIndex={-1}
                    aria-hidden="true"
                    onChange={handleInputChange}
                  />
                  <button
                    type="button"
                    className={styles.botaoToque}
                    disabled={disabled}
                    onClick={() => cameraRef.current?.click()}
                  >
                    <Camera aria-hidden="true" />
                    <span>Câmera</span>
                  </button>
                </>
              )}

              {mostrarGaleria && (
                <>
                  <input
                    ref={galeriaRef}
                    id={`${id}-galeria`}
                    type="file"
                    accept="image/*,video/*"
                    multiple
                    disabled={disabled}
                    className={styles.input}
                    tabIndex={-1}
                    aria-hidden="true"
                    onChange={handleInputChange}
                  />
                  <button
                    type="button"
                    className={styles.botaoToque}
                    disabled={disabled}
                    onClick={() => galeriaRef.current?.click()}
                  >
                    <Images aria-hidden="true" />
                    <span>Galeria</span>
                  </button>
                </>
              )}
            </div>

            <span className={styles.rules}>
              {limiteTexto ?? `Limite de ${maxSizeMB} MB por arquivo`}
            </span>
          </div>
        )}
      </div>

      {errorMessage && (
        <div
          className={styles.errorMessage}
          role="alert"
        >
          <AlertCircle aria-hidden="true" />
          <span>{errorMessage}</span>
        </div>
      )}

      {selectedFiles.length > 0 && (
        <div
          className={styles.fileList}
          aria-label="Arquivos selecionados"
        >
          {selectedFiles.map((file, index) => (
            <div
              key={`${file.name}-${file.size}-${file.lastModified}`}
              className={styles.fileItem}
            >
              <span
                className={styles.fileIcon}
                aria-hidden="true"
              >
                <FileText />
              </span>

              <span className={styles.fileInformation}>
                <strong className={styles.fileName}>
                  {file.name}
                </strong>

                <span className={styles.fileSize}>
                  {formatFileSize(file.size)}
                </span>
              </span>

              <button
                type="button"
                className={styles.removeButton}
                aria-label={`Remover arquivo ${file.name}`}
                disabled={disabled}
                onClick={() => removeFile(index)}
              >
                <X />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}