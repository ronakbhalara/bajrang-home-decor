"use client";

/* eslint-disable @next/next/no-img-element */
import { useEffect, useMemo, useRef, useState } from "react";
import {
  Camera,
  Download,
  Plus,
  Printer,
  Save,
  Share2,
  Trash2,
  UploadCloud,
} from "lucide-react";
import toast from "react-hot-toast";
import CameraDialog from "@/components/CameraDialog";
import EstimateDocument from "@/components/EstimateDocument";
import GujaratiInput from "@/components/GujaratiInput";
import { useAuth } from "@/context/AuthContext";
import {
  calculateGrandTotal,
  calculateItemAmount,
  createEmptyItem,
  formatCurrency,
} from "@/lib/format";
import { createEstimate, updateEstimate } from "@/lib/firestore";
import { compressImage } from "@/lib/image";
import { toWhatsAppNumber } from "@/lib/phone";
import { shareOnWhatsApp } from "@/lib/share";
import {
  deleteEstimateImage,
  discardEstimateImage,
  uploadEstimateImage,
} from "@/lib/storage";
import {
  downloadEstimatePdf,
  waitForImages,
} from "@/lib/pdf";

const allowedImageTypes = ["image/jpeg", "image/png", "image/webp"];
const maxPhotoSize = 50 * 1024 * 1024;
const maxUploadSize = 10 * 1024 * 1024;

const formatFileSize = (bytes) =>
  bytes >= 1024 * 1024
    ? `${(bytes / 1024 / 1024).toFixed(1)} MB`
    : `${Math.max(1, Math.round(bytes / 1024))} KB`;

const getToday = () =>
  new Date(Date.now() - new Date().getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 10);

const getEstimateNumber = () =>
  String(Math.floor(1000 + Math.random() * 9000));

const normalizeItems = (items) =>
  (items?.length ? items : [createEmptyItem()]).map((item) => {
    const normalizedItem = { ...item };
    delete normalizedItem.unit;

    return {
      ...normalizedItem,
      id: item.id || crypto.randomUUID(),
      quantity: item.quantity ?? "",
      rate: item.rate ?? "",
      amount: calculateItemAmount(item.quantity, item.rate),
    };
  });

const isBlankItem = (item) =>
  !item.description.trim() && item.quantity === "" && item.rate === "";

const isCompleteItem = (item) =>
  Boolean(item.description.trim()) && item.quantity !== "" && item.rate !== "";

// Keeps an empty row ready as soon as the last item is filled in.
const withNextRow = (items) =>
  isCompleteItem(items[items.length - 1])
    ? [...items, createEmptyItem()]
    : items;

const serializeItems = (items) =>
  items.filter((item) => !isBlankItem(item)).map(({ description, quantity, rate, amount }) => ({
    description: description.trim(),
    quantity: Number(quantity),
    rate: Number(rate),
    amount: Number(amount),
  }));

export default function EstimateForm({
  initialEstimate = null,
  mode = "create",
}) {
  const { user } = useAuth();
  const readOnly = mode === "view";
  const [estimateId, setEstimateId] = useState(
    () => initialEstimate?.id || crypto.randomUUID(),
  );
  const [customerName, setCustomerName] = useState(
    initialEstimate?.customerName || "",
  );
  const [customerPhone, setCustomerPhone] = useState(
    initialEstimate?.customerPhone || "",
  );
  const [address, setAddress] = useState(initialEstimate?.address || "");
  const [estimateNumber, setEstimateNumber] = useState(
    initialEstimate?.estimateNumber || getEstimateNumber(),
  );
  const [date, setDate] = useState(initialEstimate?.date || getToday());
  const [items, setItems] = useState(() => {
    const initialItems = normalizeItems(initialEstimate?.items);
    return readOnly ? initialItems : withNextRow(initialItems);
  });
  const [existingImages, setExistingImages] = useState(
    initialEstimate?.images || [],
  );
  const [removedExistingImages, setRemovedExistingImages] = useState([]);
  const [newImages, setNewImages] = useState([]);
  const [preparingCount, setPreparingCount] = useState(0);
  const [cameraOpen, setCameraOpen] = useState(false);
  const cameraInputRef = useRef(null);
  // Uploads of unsaved photos, by preview URL. They start as soon as a photo
  // is added so that saving does not have to wait for them.
  const uploadsRef = useRef(new Map());
  const savingRef = useRef(false);
  const [saving, setSaving] = useState(false);
  const [printEstimate, setPrintEstimate] = useState(null);
  const printRef = useRef(null);

  const resetCreateForm = () => {
    setEstimateId(crypto.randomUUID());
    setCustomerName("");
    setCustomerPhone("");
    setAddress("");
    setEstimateNumber(getEstimateNumber());
    setDate(getToday());
    setItems([createEmptyItem()]);
    setExistingImages([]);
    setRemovedExistingImages([]);
    setNewImages([]);
  };

  useEffect(() => {
    if (!printEstimate) return;
    let active = true;
    const clearPrintState = () => setPrintEstimate(null);
    window.addEventListener("afterprint", clearPrintState);
    waitForImages(printRef.current).then(() => {
      if (active) window.print();
    });

    return () => {
      active = false;
      window.removeEventListener("afterprint", clearPrintState);
    };
  }, [printEstimate]);

  // Closing the page without saving removes the photos uploaded so far.
  useEffect(() => {
    const uploads = uploadsRef.current;
    const discardUploads = (event) => {
      if (event.persisted || savingRef.current) return;
      uploads.forEach(({ storagePath }) => {
        if (storagePath) discardEstimateImage(storagePath);
      });
    };
    window.addEventListener("pagehide", discardUploads);
    return () => window.removeEventListener("pagehide", discardUploads);
  }, []);

  const keptExistingImages = existingImages.filter(
    (image) =>
      !removedExistingImages.some(
        (removed) => removed.storagePath === image.storagePath,
      ),
  );

  const grandTotal = useMemo(() => calculateGrandTotal(items), [items]);

  const documentEstimate = useMemo(
    () => ({
      id: estimateId,
      customerName,
      customerPhone,
      address,
      estimateNumber,
      date,
      items: serializeItems(items),
      grandTotal,
      images: [
        ...keptExistingImages,
        ...newImages.map((image) => ({
          imageUrl: image.previewUrl,
          storagePath: image.previewUrl,
          fileName: image.file.name,
        })),
      ],
    }),
    [
      address,
      customerName,
      customerPhone,
      date,
      estimateId,
      estimateNumber,
      grandTotal,
      items,
      keptExistingImages,
      newImages,
    ],
  );

  const updateItem = (id, field, value) => {
    if (
      (field === "quantity" || field === "rate") &&
      value !== "" &&
      Number(value) < 0
    ) {
      toast.error("Quantity and rate cannot be negative.");
      return;
    }

    setItems((currentItems) =>
      withNextRow(
        currentItems.map((item) => {
          if (item.id !== id) return item;
          const nextItem = { ...item, [field]: value };
          return {
            ...nextItem,
            amount: calculateItemAmount(nextItem.quantity, nextItem.rate),
          };
        }),
      ),
    );
  };

  const addItem = () => {
    setItems((currentItems) => [...currentItems, createEmptyItem()]);
  };

  const removeItem = (id) => {
    setItems((currentItems) =>
      currentItems.length === 1
        ? currentItems
        : withNextRow(currentItems.filter((item) => item.id !== id)),
    );
  };

  const startUpload = ({ file, previewUrl }) => {
    const upload = { storagePath: "", failed: false };
    upload.request = uploadEstimateImage(file, user.uid, estimateId).then(
      (uploaded) => {
        upload.storagePath = uploaded.storagePath;
        return uploaded;
      },
    );
    // Reported when saving, which tries a failed upload once more.
    upload.request.catch(() => {
      upload.failed = true;
    });
    uploadsRef.current.set(previewUrl, upload);
    return upload.request;
  };

  const getUpload = (image) => {
    const upload = uploadsRef.current.get(image.previewUrl);
    return !upload || upload.failed
      ? startUpload(image)
      : upload.request.catch(() => startUpload(image));
  };

  const addPhotos = async (files) => {
    const validFiles = files.filter((file) => {
      if (!allowedImageTypes.includes(file.type)) {
        toast.error(
          `${file.name} is not a supported JPG, JPEG, PNG or WEBP image.`,
        );
        return false;
      }
      if (file.size > maxPhotoSize) {
        toast.error(`${file.name} exceeds the 50 MB image limit.`);
        return false;
      }
      return true;
    });

    if (!validFiles.length) return;

    setPreparingCount((current) => current + validFiles.length);
    let originalSize = 0;
    let finalSize = 0;
    // One at a time: several full-size photos at once can exhaust a phone.
    for (const original of validFiles) {
      try {
        const file = await compressImage(original);
        if (file.size > maxUploadSize) {
          throw new Error(`${original.name} is too large to upload.`);
        }
        originalSize += original.size;
        finalSize += file.size;
        const image = { file, previewUrl: URL.createObjectURL(file) };
        startUpload(image);
        setNewImages((current) => [...current, image]);
      } catch (error) {
        toast.error(error?.message || `${original.name} could not be added.`);
      } finally {
        setPreparingCount((current) => current - 1);
      }
    }

    if (finalSize < originalSize) {
      toast.success(
        `Photo size reduced from ${formatFileSize(originalSize)} to ${formatFileSize(finalSize)}.`,
      );
    }
  };

  const handleFiles = (event) => {
    const files = [...event.target.files];
    event.target.value = "";
    addPhotos(files);
  };

  const openCamera = () => {
    // Phones take better photos with their own camera app.
    const isTouchDevice = window.matchMedia("(pointer: coarse)").matches;
    if (isTouchDevice || !navigator.mediaDevices?.getUserMedia) {
      cameraInputRef.current.click();
    } else {
      setCameraOpen(true);
    }
  };

  const removeNewImage = (previewUrl) => {
    const upload = uploadsRef.current.get(previewUrl);
    uploadsRef.current.delete(previewUrl);
    upload?.request
      .then(({ storagePath }) => deleteEstimateImage(storagePath))
      .catch(() => {});
    URL.revokeObjectURL(previewUrl);
    setNewImages((current) =>
      current.filter((image) => image.previewUrl !== previewUrl),
    );
  };

  const removeExistingImage = (image) => {
    setRemovedExistingImages((current) => [...current, image]);
  };

  const validate = () => {
    if (!customerName.trim()) return "Customer name is required.";
    if (customerPhone.trim() && !toWhatsAppNumber(customerPhone)) {
      return "Enter a valid 10-digit mobile number.";
    }
    if (!address.trim()) return "Customer address is required.";
    if (!estimateNumber.trim()) return "Bill number is required.";
    if (!date) return "Bill date is required.";
    const filledItems = items.filter((item) => !isBlankItem(item));
    if (
      !filledItems.length ||
      filledItems.some(
        (item) =>
          !item.description.trim() ||
          item.quantity === "" ||
          Number(item.quantity) <= 0 ||
          item.rate === "" ||
          Number(item.rate) < 0,
      )
    ) {
      return "Every item needs a description, positive quantity and valid rate.";
    }
    return "";
  };

  const handleSave = async () => {
    const validationError = validate();
    if (validationError) {
      toast.error(validationError);
      return;
    }

    setSaving(true);
    savingRef.current = true;
    let firestoreSaved = false;

    try {
      const uploadResults = await Promise.allSettled(
        newImages.map(getUpload),
      );
      const failedUpload = uploadResults.find(
        (result) => result.status === "rejected",
      );
      // Finished uploads are kept, so saving again only repeats failed ones.
      if (failedUpload) throw failedUpload.reason;
      const uploadedImages = uploadResults.map((result) => result.value);

      const payload = {
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        address: address.trim(),
        estimateNumber: estimateNumber.trim(),
        date,
        items: serializeItems(items),
        grandTotal,
        images: [...keptExistingImages, ...uploadedImages],
      };

      if (mode === "edit") {
        await updateEstimate(estimateId, payload);
      } else {
        await createEstimate(payload, estimateId);
      }
      firestoreSaved = true;
      uploadsRef.current.clear();

      // Sync the form before image cleanup so a cleanup failure cannot cause
      // already saved images to be uploaded again on the next save.
      newImages.forEach((image) => URL.revokeObjectURL(image.previewUrl));
      if (mode === "edit") {
        setExistingImages(payload.images);
        setRemovedExistingImages([]);
        setNewImages([]);
      } else {
        resetCreateForm();
      }

      if (removedExistingImages.length) {
        await Promise.all(
          removedExistingImages.map((image) =>
            deleteEstimateImage(image.storagePath),
          ),
        );
      }

      toast.success(
        mode === "edit"
          ? "Estimate updated successfully."
          : "Estimate saved successfully.",
      );
    } catch (error) {
      toast.error(
        firestoreSaved
          ? "The estimate was saved, but a removed image could not be deleted."
          : error?.message || "The estimate could not be saved.",
      );
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  };

  const handleDownload = async () => {
    try {
      await downloadEstimatePdf(documentEstimate);
      toast.success("PDF downloaded successfully.");
    } catch (error) {
      toast.error(error?.message || "The PDF could not be generated.");
    }
  };

  const handlePrint = () => {
    setPrintEstimate({ ...documentEstimate, nonce: Date.now() });
  };

  return (
    <div className="estimate-page">
      <div className="page-heading">
        <div>
          <h1>
            {readOnly
              ? "View estimate"
              : mode === "edit"
                ? "Edit estimate"
                : "New estimate"}
          </h1>
        </div>
        <div className="heading-actions">
          <button type="button" className="button secondary" onClick={handleDownload}>
            <Download size={18} />
            Download PDF
          </button>
          <button type="button" className="button secondary" onClick={handlePrint}>
            <Printer size={18} />
            Print
          </button>
          <button type="button" className="button secondary" onClick={() => shareOnWhatsApp(documentEstimate)}>
            <Share2 size={18} />
            WhatsApp
          </button>
        </div>
      </div>

      <div className="estimate-layout">
        <section className="bill-sheet">
          <div className="form-grid">
            <div className="field field-customer">
              <label htmlFor="customerName">M/s, customer name</label>
              <input
                id="customerName"
                value={customerName}
                onChange={(event) => setCustomerName(event.target.value)}
                disabled={readOnly}
                placeholder="Enter customer name"
              />
            </div>
            <div className="field field-phone">
              <label htmlFor="customerPhone">Mobile no. (not on bill)</label>
              <input
                id="customerPhone"
                type="tel"
                inputMode="tel"
                autoComplete="off"
                value={customerPhone}
                onChange={(event) => setCustomerPhone(event.target.value)}
                disabled={readOnly}
                placeholder={readOnly ? "" : "For WhatsApp"}
              />
            </div>
            <div className="field field-bill-number">
              <label htmlFor="estimateNumber">Bill No.</label>
              <input
                id="estimateNumber"
                value={estimateNumber}
                onChange={(event) => setEstimateNumber(event.target.value)}
                disabled={readOnly}
              />
            </div>
            <div className="field field-address">
              <label htmlFor="address">Address</label>
              <textarea
                id="address"
                value={address}
                onChange={(event) => setAddress(event.target.value)}
                disabled={readOnly}
                placeholder="Enter complete customer address"
                rows={1}
              />
            </div>
            <div className="field field-date">
              <label htmlFor="date">Date</label>
              <input
                id="date"
                type="date"
                value={date}
                onChange={(event) => setDate(event.target.value)}
                disabled={readOnly}
              />
            </div>
          </div>

          <div className="items-table-wrap">
            <table className="items-table">
              <thead>
                <tr>
                  <th>No.</th>
                  <th>Description</th>
                  <th>Qty</th>
                  <th>Rate</th>
                  <th>Amount</th>
                  {!readOnly ? (
                    <th className="action-cell">
                      <span className="sr-only">Remove</span>
                    </th>
                  ) : null}
                </tr>
              </thead>
              <tbody>
                {items.map((item, index) => (
                  <tr key={item.id}>
                    <td className="number-cell">{index + 1}</td>
                    <td className="description-cell">
                      <GujaratiInput
                        value={item.description}
                        onChange={(value) =>
                          updateItem(item.id, "description", value)
                        }
                        disabled={readOnly}
                        placeholder={readOnly ? "" : "Type an item, e.g. sofa"}
                        aria-label={`Item ${index + 1} description`}
                      />
                    </td>
                    <td data-label="Qty">
                      <input
                        type="number"
                        inputMode="decimal"
                        aria-label={`Item ${index + 1} quantity`}
                        min="0"
                        step="0.01"
                        value={item.quantity}
                        onChange={(event) =>
                          updateItem(item.id, "quantity", event.target.value)
                        }
                        disabled={readOnly}
                      />
                    </td>
                    <td data-label="Rate">
                      <input
                        type="number"
                        inputMode="decimal"
                        aria-label={`Item ${index + 1} rate`}
                        min="0"
                        step="0.01"
                        value={item.rate}
                        onChange={(event) =>
                          updateItem(item.id, "rate", event.target.value)
                        }
                        disabled={readOnly}
                      />
                    </td>
                    <td className="amount-cell" data-label="Amount">
                      {formatCurrency(item.amount)}
                    </td>
                    {!readOnly ? (
                      <td className="action-cell">
                        <button
                          type="button"
                          className="remove-row"
                          onClick={() => removeItem(item.id)}
                          disabled={items.length === 1}
                          aria-label={`Remove item ${index + 1}`}
                        >
                          <Trash2 size={18} />
                        </button>
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="grand-total">
                  <td colSpan={3} className="add-item-cell">
                    {!readOnly ? (
                      <button
                        type="button"
                        className="add-item-button"
                        onClick={addItem}
                      >
                        <Plus size={18} />
                        Add item
                      </button>
                    ) : null}
                  </td>
                  <th scope="row">TOTAL</th>
                  <td className="grand-total-amount">
                    <strong>{formatCurrency(grandTotal)}</strong>
                  </td>
                  {!readOnly ? <td className="action-cell" /> : null}
                </tr>
              </tfoot>
            </table>
          </div>

          {!readOnly ? (
            <div className="image-upload-section">
              <div className="section-heading">
                <div>
                  <h2>Customer images</h2>
                  <p>JPG, PNG or WEBP. Large photos are made smaller automatically.</p>
                </div>
                <div className="image-actions">
                  <button
                    type="button"
                    className="button secondary"
                    onClick={openCamera}
                    disabled={saving}
                  >
                    <Camera size={18} />
                    Take photo
                  </button>
                  <input
                    ref={cameraInputRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    aria-label="Take photo"
                    hidden
                    onChange={handleFiles}
                  />
                  <label className="button secondary upload-button">
                    <UploadCloud size={18} />
                    Upload images
                    <input
                      type="file"
                      accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                      multiple
                      onChange={handleFiles}
                      disabled={saving}
                    />
                  </label>
                </div>
              </div>

              <div className="image-grid">
                {keptExistingImages.map((image) => (
                  <div className="image-card" key={image.storagePath}>
                    <img src={image.imageUrl} alt={image.fileName} />
                    <button
                      type="button"
                      onClick={() => removeExistingImage(image)}
                      disabled={saving}
                      aria-label={`Remove ${image.fileName}`}
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                ))}
                {newImages.map((image) => (
                  <div className="image-card" key={image.previewUrl}>
                    <img src={image.previewUrl} alt={image.file.name} />
                    <button
                      type="button"
                      onClick={() => removeNewImage(image.previewUrl)}
                      disabled={saving}
                      aria-label={`Remove ${image.file.name}`}
                    >
                      <Trash2 size={16} />
                    </button>
                  </div>
                ))}
                {preparingCount ? (
                  <div className="image-card is-preparing">
                    <div
                      className="spinner"
                      role="status"
                      aria-label="Preparing photos"
                    />
                  </div>
                ) : null}
              </div>

              {cameraOpen ? (
                <CameraDialog
                  onCapture={(file) => addPhotos([file])}
                  onClose={() => setCameraOpen(false)}
                />
              ) : null}
            </div>
          ) : null}

          {!readOnly ? (
            <div className="form-actions">
              <button
                type="button"
                className="button primary save-button"
                onClick={handleSave}
                disabled={saving || preparingCount > 0}
              >
                <Save size={18} />
                {saving
                  ? "Saving..."
                  : mode === "edit"
                    ? "Update estimate"
                    : "Save estimate"}
              </button>
            </div>
          ) : null}
        </section>

      </div>

      <div className="print-only" ref={printRef}>
        {printEstimate ? <EstimateDocument estimate={printEstimate} /> : null}
      </div>
    </div>
  );
}
