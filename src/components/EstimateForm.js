"use client";

/* eslint-disable @next/next/no-img-element */
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Camera,
  Download,
  FileCheck,
  Plus,
  Printer,
  Save,
  Send,
  Share2,
  Trash2,
  UploadCloud,
} from "lucide-react";
import toast from "react-hot-toast";
import CameraDialog from "@/components/CameraDialog";
import CropDialog from "@/components/CropDialog";
import EstimateDocument from "@/components/EstimateDocument";
import GujaratiInput from "@/components/GujaratiInput";
import PaymentModeField from "@/components/PaymentModeField";
import PhoneInput from "@/components/PhoneInput";
import { useAuth } from "@/context/AuthContext";
import { useWhatsApp } from "@/context/WhatsAppContext";
import { movePayments } from "@/lib/account-store";
import { getCustomerOptions } from "@/lib/accounts";
import {
  calculateGrandTotal,
  calculateItemAmount,
  calculatePayable,
  createEmptyItem,
  createHeading,
  createSingleHeading,
  formatCurrency,
  getQuantityNumber,
  getToday,
  getVisibleItems,
  groupItems,
  isHeading,
  serializeQuantity,
  sumItemAmounts,
  toAmount,
} from "@/lib/format";
import {
  createEstimate,
  getCachedEstimates,
  getNextBillNumber,
  listEstimates,
  updateEstimate,
} from "@/lib/firestore";
import { compressImage } from "@/lib/image";
import { toWhatsAppNumber } from "@/lib/phone";
import {
  createPhotoGroup,
  groupPhotos,
  isInGroup,
  splitPhotoGroups,
} from "@/lib/photo-groups";
import { printEstimate as printEstimatePages } from "@/lib/print";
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

const normalizeItems = (items, isFinalBill) =>
  (items?.length ? items : [createEmptyItem()]).map((item) => {
    if (isHeading(item)) return { ...item, id: item.id || crypto.randomUUID() };

    const normalizedItem = { ...item };
    delete normalizedItem.unit;

    // What was left empty on a final bill is stored as 0.
    if (isFinalBill) {
      return {
        ...normalizedItem,
        id: item.id || crypto.randomUUID(),
        quantity: item.quantity || "",
        rate: item.rate || "",
        amount: item.amount || "",
      };
    }

    return {
      ...normalizedItem,
      id: item.id || crypto.randomUUID(),
      quantity: item.quantity ?? "",
      rate: item.rate ?? "",
      amount: calculateItemAmount(item.quantity, item.rate),
    };
  });

const isBlankItem = (item) =>
  !isHeading(item) &&
  !item.description.trim() &&
  item.quantity === "" &&
  item.rate === "" &&
  !Number(item.amount);

// A final bill item only needs a description.
const isCompleteItem = (item, isFinalBill) =>
  !isHeading(item) &&
  Boolean(item.description.trim()) &&
  (isFinalBill || (item.quantity !== "" && item.rate !== ""));

// On a final bill the amount can be typed. It is worked out again when the
// quantity or rate changes, and a typed one stays if one of them is empty.
const getNextAmount = (item, nextItem, isFinalBill) => {
  const amount = calculateItemAmount(nextItem.quantity, nextItem.rate);
  if (!isFinalBill || amount) return amount;
  const previous = calculateItemAmount(item.quantity, item.rate);
  return previous && previous === toAmount(item.amount) ? "" : item.amount;
};

// Keeps an empty row ready as soon as the last item is filled in.
const withNextRow = (items, isFinalBill) =>
  isHeading(items.at(-1)) || isCompleteItem(items.at(-1), isFinalBill)
    ? [...items, createEmptyItem()]
    : items;

// Drops the marks before single items once no single item is left below them.
const withoutEmptySingles = (items) =>
  items.filter(
    (item, index) =>
      !item.isSingle || (items[index + 1] && !isHeading(items[index + 1])),
  );

// Rooms without items are left out.
const serializeItems = (items) =>
  groupItems(items.filter((item) => !isBlankItem(item)))
    .filter((group) => group.items.length)
    .flatMap(({ heading, items: groupedItems }, index) => [
      ...(heading
        ? [{ type: heading.type, description: heading.description.trim() }]
        : index
          ? [{ type: "heading", description: "", isSingle: true }]
          : []),
      ...groupedItems.map(({ description, quantity, rate, amount }) => ({
        description: description.trim(),
        quantity: serializeQuantity(quantity),
        rate: Number(rate),
        amount: toAmount(amount),
      })),
    ]);

export default function EstimateForm({
  initialEstimate = null,
  mode = "create",
  finalBill = false,
}) {
  const router = useRouter();
  const whatsApp = useWhatsApp();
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
  // Earlier customers, offered while the mobile number is typed.
  const [knownEstimates, setKnownEstimates] = useState(
    () => getCachedEstimates() || [],
  );
  const customerOptions = useMemo(
    () => getCustomerOptions(knownEstimates),
    [knownEstimates],
  );
  // The next number of the series, used until another one is typed.
  const [nextNumber, setNextNumber] = useState("");
  const [typedNumber, setTypedNumber] = useState(
    mode === "create" ? null : initialEstimate?.estimateNumber || "",
  );
  const estimateNumber = typedNumber ?? nextNumber;
  const [date, setDate] = useState(initialEstimate?.date || getToday());
  // A final bill is the same estimate with a discount, an advance and photos.
  const [isFinalBill, setIsFinalBill] = useState(
    finalBill || Boolean(initialEstimate?.isFinalBill),
  );
  const [items, setItems] = useState(() => {
    const initialItems = normalizeItems(initialEstimate?.items, isFinalBill);
    return readOnly ? initialItems : withNextRow(initialItems, isFinalBill);
  });
  const [discount, setDiscount] = useState(initialEstimate?.discount || "");
  const [advanceAmount, setAdvanceAmount] = useState(
    initialEstimate?.advanceAmount || "",
  );
  const [advanceMode, setAdvanceMode] = useState(
    initialEstimate?.advanceMode || "",
  );
  const [initialPhotos] = useState(() =>
    splitPhotoGroups(initialEstimate || {}),
  );
  const [existingImages, setExistingImages] = useState(initialPhotos.images);
  const [removedExistingImages, setRemovedExistingImages] = useState([]);
  const [newImages, setNewImages] = useState([]);
  // Each photo has a group of its own, which holds its note.
  const [photoGroups, setPhotoGroups] = useState(initialPhotos.photoGroups);
  // How many photos are still being made smaller.
  const [preparingCount, setPreparingCount] = useState(0);
  const [cameraOpen, setCameraOpen] = useState(false);
  // The photo in the crop dialog, with the callbacks that close it.
  const [cropping, setCropping] = useState(null);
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
    setNextNumber("");
    setTypedNumber(null);
    setDate(getToday());
    setItems([createEmptyItem()]);
    setDiscount("");
    setAdvanceAmount("");
    setAdvanceMode("");
    setExistingImages([]);
    setRemovedExistingImages([]);
    setNewImages([]);
    setPhotoGroups([]);
  };

  useEffect(() => {
    if (readOnly) return;
    let active = true;
    listEstimates()
      .then((estimates) => {
        if (active) setKnownEstimates(estimates);
      })
      // Without the list the form works as usual, only without suggestions.
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [readOnly, estimateId]);

  useEffect(() => {
    if (mode !== "create") return;
    let active = true;
    getNextBillNumber()
      .then((number) => {
        if (active) setNextNumber(String(number));
      })
      // Saving asks for the number again and reports a failure.
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [mode, estimateId]);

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

  const grandTotal = useMemo(
    () => (isFinalBill ? sumItemAmounts(items) : calculateGrandTotal(items)),
    [isFinalBill, items],
  );

  const groups = groupItems(getVisibleItems(items, isFinalBill));
  const hasRooms = groups.some(({ heading }) => heading);

  const payable = calculatePayable({
    grandTotal,
    isFinalBill,
    discount,
    advanceAmount,
  });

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
      isFinalBill,
      discount: Number(discount),
      advanceAmount: Number(advanceAmount),
      advanceMode,
      photoGroups,
      images: [
        ...keptExistingImages,
        ...newImages.map((image) => ({
          imageUrl: image.previewUrl,
          storagePath: image.previewUrl,
          groupId: image.groupId,
        })),
      ],
    }),
    [
      address,
      advanceAmount,
      advanceMode,
      customerName,
      customerPhone,
      date,
      discount,
      estimateId,
      estimateNumber,
      grandTotal,
      isFinalBill,
      items,
      keptExistingImages,
      newImages,
      photoGroups,
    ],
  );

  const photos = groupPhotos(photoGroups, documentEstimate.images);

  const updateItem = (id, field, value) => {
    if (
      (field === "quantity" && value.trim().startsWith("-")) ||
      (["rate", "amount"].includes(field) && Number(value) < 0)
    ) {
      toast.error("Quantity, rate and amount cannot be negative.");
      return;
    }

    setItems((currentItems) =>
      withNextRow(
        currentItems.map((item) => {
          if (item.id !== id) return item;
          const nextItem = { ...item, [field]: value };
          return ["quantity", "rate"].includes(field)
            ? { ...nextItem, amount: getNextAmount(item, nextItem, isFinalBill) }
            : nextItem;
        }),
        isFinalBill,
      ),
    );
  };

  // Adds the item at the end of the room whose last row is given.
  const addItem = (lastRowId) => {
    setItems((currentItems) => {
      const index = currentItems.findIndex((item) => item.id === lastRowId);
      return [
        ...currentItems.slice(0, index + 1),
        createEmptyItem(),
        ...currentItems.slice(index + 1),
      ];
    });
  };

  // Adds an item at the end of the bill that is in no room.
  const addSingleItem = () => {
    setItems((currentItems) => {
      const lastGroup = groupItems(currentItems).at(-1);
      // A final bill does not show the rooms.
      if (isFinalBill || !lastGroup.heading) {
        return [...currentItems, createEmptyItem()];
      }
      // The empty row kept ready at the end moves out of the room.
      const keptItems =
        lastGroup.items.length > 1 && isBlankItem(currentItems.at(-1))
          ? currentItems.slice(0, -1)
          : currentItems;
      return [...keptItems, createSingleHeading(), createEmptyItem()];
    });
  };

  const addRoom = () => {
    setItems((currentItems) => {
      // The empty row kept ready at the end moves into the new room.
      const keptItems = isBlankItem(currentItems.at(-1))
        ? currentItems.slice(0, -1)
        : currentItems;
      return [
        ...withoutEmptySingles(keptItems),
        { ...createHeading(), isNew: true },
        createEmptyItem(),
      ];
    });
  };

  const removeItem = (id) => {
    setItems((currentItems) => {
      if (currentItems.length === 1) return currentItems;
      const keptItems = withoutEmptySingles(
        currentItems.filter((item) => item.id !== id),
      );
      return keptItems.length
        ? withNextRow(keptItems, isFinalBill)
        : [createEmptyItem()];
    });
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

  // Shows the crop dialog for one photo. Resolves to null if it is skipped.
  const askCrop = (file, position, total) =>
    new Promise((resolve) => {
      const url = URL.createObjectURL(file);
      const close = (answer) => {
        setCropping(null);
        URL.revokeObjectURL(url);
        resolve(answer);
      };
      setCropping({
        url,
        position,
        total,
        onDone: (crop, { addRest = false } = {}) => close({ crop, addRest }),
        onSkip: () => close(null),
      });
    });

  const choosePhotos = async (files) => {
    const chosen = [];
    for (let index = 0; index < files.length; index += 1) {
      const answer = await askCrop(files[index], index + 1, files.length);
      if (answer) chosen.push({ original: files[index], crop: answer.crop });
      if (answer?.addRest) {
        files
          .slice(index + 1)
          .forEach((original) => chosen.push({ original, crop: null }));
        break;
      }
    }
    return chosen;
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

    const photos = await choosePhotos(validFiles);
    if (photos.length) preparePhotos(photos);
    return photos.length > 0;
  };

  const preparePhotos = async (photos) => {
    setPreparingCount((current) => current + photos.length);
    let originalSize = 0;
    let finalSize = 0;
    // One at a time: several full-size photos at once can exhaust a phone.
    for (const { original, crop } of photos) {
      try {
        const file = await compressImage(original, crop);
        if (file.size > maxUploadSize) {
          throw new Error(`${original.name} is too large to upload.`);
        }
        originalSize += original.size;
        finalSize += file.size;
        const group = createPhotoGroup();
        const image = {
          file,
          previewUrl: URL.createObjectURL(file),
          groupId: group.id,
        };
        startUpload(image);
        setPhotoGroups((current) => [...current, group]);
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

  const updatePhotoNote = (groupId, note) => {
    setPhotoGroups((current) =>
      current.map((group) => (group.id === groupId ? { ...group, note } : group)),
    );
  };

  // Removes a photo with its note.
  const removePhotoGroup = (group) => {
    keptExistingImages
      .filter((image) => isInGroup(image, group))
      .forEach(removeExistingImage);
    newImages
      .filter((image) => isInGroup(image, group))
      .forEach((image) => removeNewImage(image.previewUrl));
    setPhotoGroups((current) => current.filter(({ id }) => id !== group.id));
  };

  const usesSeries =
    mode === "create" &&
    (typedNumber === null ||
      (nextNumber !== "" && typedNumber.trim() === nextNumber));

  const validate = () => {
    if (!customerName.trim()) return "Customer name is required.";
    if (customerPhone.trim() && !toWhatsAppNumber(customerPhone)) {
      return "Enter a valid 10-digit mobile number.";
    }
    if (isFinalBill && !customerPhone.trim()) {
      return "A final bill needs the mobile number for the customer's account.";
    }
    if (!address.trim()) return "Customer address is required.";
    if (!usesSeries && !estimateNumber.trim()) return "Bill number is required.";
    if (!date) return "Bill date is required.";
    if (
      groups.some(
        ({ heading, items: groupedItems }) =>
          heading &&
          !heading.description.trim() &&
          groupedItems.some((item) => !isBlankItem(item)),
      )
    ) {
      return "Every room needs a name.";
    }
    const filledItems = items.filter(
      (item) => !isHeading(item) && !isBlankItem(item),
    );
    if (isFinalBill) {
      if (
        !filledItems.length ||
        filledItems.some((item) => !item.description.trim())
      ) {
        return "Every item needs a description.";
      }
      if (
        filledItems.some(
          (item) =>
            String(item.quantity).trim() &&
            getQuantityNumber(item.quantity) <= 0,
        )
      ) {
        return "Write the quantity as 2 or 2 mt, or leave it empty.";
      }
    } else if (
      !filledItems.length ||
      filledItems.some(
        (item) =>
          !item.description.trim() ||
          getQuantityNumber(item.quantity) <= 0 ||
          item.rate === "" ||
          Number(item.rate) < 0,
      )
    ) {
      return "Every item needs a description, a quantity such as 2 or 2 mt, and a valid rate.";
    }
    if (isFinalBill) {
      if (Number(discount) < 0 || Number(advanceAmount) < 0) {
        return "Discount and advance cannot be negative.";
      }
      if (payable < 0) {
        return "Discount and advance cannot be more than the bill amount.";
      }
      if (Number(advanceAmount) > 0 && !advanceMode) {
        return "Choose how the advance was paid: Cash or Google Pay.";
      }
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
      const uploadedImages = uploadResults.map((result, index) => ({
        ...result.value,
        groupId: newImages[index].groupId,
      }));
      const images = [...keptExistingImages, ...uploadedImages];

      const payload = {
        customerName: customerName.trim(),
        customerPhone: customerPhone.trim(),
        address: address.trim(),
        // Left empty, the number is assigned while saving, so a bill saved on
        // another device in the meantime cannot get the same one.
        estimateNumber: usesSeries ? "" : estimateNumber.trim(),
        date,
        items: serializeItems(items),
        grandTotal,
        ...(isFinalBill && {
          isFinalBill,
          discount: Number(discount),
          advanceAmount: Number(advanceAmount),
          advanceMode: Number(advanceAmount) > 0 ? advanceMode : "",
          photoGroups: groupPhotos(photoGroups, images).map(({ id, note }) => ({
            id,
            note: note.trim(),
          })),
        }),
        images,
      };

      let savedNumber = payload.estimateNumber;
      if (mode === "edit") {
        await updateEstimate(estimateId, payload);
      } else {
        savedNumber = await createEstimate(payload, estimateId);
      }
      firestoreSaved = true;
      uploadsRef.current.clear();

      if (initialEstimate?.isFinalBill) {
        await movePayments(
          "customer",
          initialEstimate.customerPhone,
          payload.customerPhone,
        ).catch(() => {
          toast.error(
            "The bill was saved, but the payments are still under the old mobile number.",
          );
        });
      }

      // Sync the form before image cleanup so a cleanup failure cannot cause
      // already saved images to be uploaded again on the next save.
      newImages.forEach((image) => URL.revokeObjectURL(image.previewUrl));
      if (mode === "edit") {
        setExistingImages(payload.images);
        setRemovedExistingImages([]);
        setNewImages([]);
        // Go on with an empty form, as after a new estimate.
        router.replace("/admin/estimate");
      } else {
        resetCreateForm();
        window.scrollTo(0, 0);
      }

      if (removedExistingImages.length) {
        await Promise.all(
          removedExistingImages.map((image) =>
            deleteEstimateImage(image.storagePath),
          ),
        );
      }

      const savedLabel = isFinalBill
        ? "Final bill saved."
        : mode === "edit"
          ? "Estimate updated."
          : "Estimate saved.";
      toast.success(
        (current) => (
          <span>
            {savedLabel} Bill no. {savedNumber}
            <button
              type="button"
              className="toast-link"
              onClick={() => {
                toast.dismiss(current.id);
                router.push(
                  `/admin/estimate?id=${estimateId}&${isFinalBill ? "view" : "final"}=1`,
                );
              }}
            >
              {isFinalBill ? "Open final bill" : "Make final bill"}
            </button>
          </span>
        ),
        { duration: 10000 },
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
    printEstimatePages(documentEstimate, () =>
      setPrintEstimate({ ...documentEstimate, nonce: Date.now() }),
    );
  };

  const renderAddItem = (onClick, label = "Add item") => (
    <button type="button" className="add-item-button" onClick={onClick}>
      <Plus size={18} />
      {label}
    </button>
  );

  // Each room has its own button to add items. This one adds outside the rooms.
  const addButtons = readOnly ? null : (
    <>
      {renderAddItem(addSingleItem, hasRooms ? "Add single item" : undefined)}
      {!isFinalBill ? (
        <button type="button" className="add-item-button" onClick={addRoom}>
          <Plus size={18} />
          Add Group
        </button>
      ) : null}
    </>
  );

  return (
    <div className="estimate-page">
      <div className="page-heading">
        <div>
          <h1>
            {isFinalBill
              ? "Final bill"
              : readOnly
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
          {whatsApp.connected ? (
            <button
              type="button"
              className="button whatsapp-button"
              onClick={() => whatsApp.sendEstimate(documentEstimate)}
              disabled={whatsApp.sending}
            >
              <Send size={18} />
              Send on WhatsApp
            </button>
          ) : null}
          {mode !== "create" && !isFinalBill ? (
            <button
              type="button"
              className="button primary"
              onClick={() =>
                // While editing, the form only switches, so nothing typed is lost.
                readOnly
                  ? router.push(`/admin/estimate?id=${estimateId}&final=1`)
                  : setIsFinalBill(true)
              }
            >
              <FileCheck size={18} />
              Final bill
            </button>
          ) : null}
        </div>
      </div>

      <div className="estimate-layout">
        <section className="bill-sheet">
          <div className="form-grid">
            <div className="field field-customer">
              <label htmlFor="customerName">M/s, customer name</label>
              <GujaratiInput
                id="customerName"
                value={customerName}
                onChange={setCustomerName}
                disabled={readOnly}
                placeholder="Enter customer name"
              />
            </div>
            <div className="field field-phone">
              <label htmlFor="customerPhone">Mobile no.</label>
              <PhoneInput
                id="customerPhone"
                value={customerPhone}
                onChange={setCustomerPhone}
                options={customerOptions}
                onSelect={(customer) => {
                  setCustomerPhone(customer.phone);
                  setCustomerName(customer.name);
                  setAddress(customer.address);
                }}
                disabled={readOnly}
                placeholder={readOnly ? "" : "For bill and WhatsApp"}
              />
            </div>
            <div className="field field-bill-number">
              <label htmlFor="estimateNumber">Bill No.</label>
              <input
                id="estimateNumber"
                value={estimateNumber}
                onChange={(event) => setTypedNumber(event.target.value)}
                disabled={readOnly}
              />
            </div>
            <div className="field field-address">
              <label htmlFor="address">Address</label>
              <GujaratiInput
                multiline
                id="address"
                value={address}
                onChange={setAddress}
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
                  <th>Qty / Unit</th>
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
                {groups.map(({ id, heading, items: groupedItems, firstNumber, total }) => (
                  <Fragment key={id || "first"}>
                    {heading ? (
                      <tr className="room-row">
                        <td colSpan={5} className="room-cell">
                          <GujaratiInput
                            value={heading.description}
                            onChange={(value) =>
                              updateItem(heading.id, "description", value)
                            }
                            disabled={readOnly}
                            autoFocus={heading.isNew}
                            placeholder="Room name, e.g. Bed room"
                            aria-label="Room name"
                          />
                        </td>
                        {!readOnly ? (
                          <td className="action-cell">
                            <button
                              type="button"
                              className="remove-row"
                              onClick={() => removeItem(heading.id)}
                              aria-label="Remove room name"
                              title="Remove room name (items stay)"
                            >
                              <Trash2 size={18} />
                            </button>
                          </td>
                        ) : null}
                      </tr>
                    ) : null}
                    {groupedItems.map((item, index) => (
                      <tr key={item.id}>
                        <td className="number-cell">{firstNumber + index}</td>
                        <td className="description-cell">
                          <GujaratiInput
                            value={item.description}
                            onChange={(value) =>
                              updateItem(item.id, "description", value)
                            }
                            disabled={readOnly}
                            placeholder={readOnly ? "" : "Type an item, e.g. sofa"}
                            aria-label={`Item ${firstNumber + index} description`}
                          />
                        </td>
                        <td data-label="Qty / Unit">
                          <input
                            type="text"
                            autoComplete="off"
                            maxLength={14}
                            placeholder={readOnly ? "" : "2 mt"}
                            aria-label={`Item ${firstNumber + index} quantity and unit`}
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
                            aria-label={`Item ${firstNumber + index} rate`}
                            min="0"
                            step="0.01"
                            value={item.rate}
                            onChange={(event) =>
                              updateItem(item.id, "rate", event.target.value)
                            }
                            disabled={readOnly}
                          />
                        </td>
                        {isFinalBill && !readOnly ? (
                          <td className="amount-input" data-label="Amount">
                            <input
                              type="number"
                              inputMode="decimal"
                              aria-label={`Item ${firstNumber + index} amount`}
                              min="0"
                              step="0.01"
                              value={item.amount || ""}
                              onChange={(event) =>
                                updateItem(item.id, "amount", event.target.value)
                              }
                            />
                          </td>
                        ) : (
                          <td className="amount-cell" data-label="Amount">
                            {isFinalBill && !item.amount
                              ? ""
                              : formatCurrency(item.amount)}
                          </td>
                        )}
                        {!readOnly ? (
                          <td className="action-cell">
                            <button
                              type="button"
                              className="remove-row"
                              onClick={() => removeItem(item.id)}
                              disabled={items.length === 1}
                              aria-label={`Remove item ${firstNumber + index}`}
                            >
                              <Trash2 size={18} />
                            </button>
                          </td>
                        ) : null}
                      </tr>
                    ))}
                    {heading ? (
                      <tr className="room-total-row">
                        <td colSpan={3}>
                          <div>
                            {!readOnly
                              ? renderAddItem(() =>
                                  addItem((groupedItems.at(-1) || heading).id),
                                )
                              : null}
                            <span>{heading.description}</span>
                          </div>
                        </td>
                        <th scope="row">Total</th>
                        <td className="amount-cell">{formatCurrency(total)}</td>
                        {!readOnly ? <td className="action-cell" /> : null}
                      </tr>
                    ) : null}
                  </Fragment>
                ))}
              </tbody>
              <tfoot>
                {isFinalBill ? (
                  <>
                    <tr className="adjustment-row">
                      <td colSpan={3} className="add-item-cell">
                        {addButtons}
                      </td>
                      <th scope="row">Sub Total</th>
                      <td className="amount-cell">
                        {formatCurrency(grandTotal)}
                      </td>
                      {!readOnly ? <td className="action-cell" /> : null}
                    </tr>
                    {[
                      ["advanceAmount", "Advance", advanceAmount, setAdvanceAmount],
                      ["discount", "Discount", discount, setDiscount],
                    ].map(([id, label, value, setValue]) => (
                      <tr className="adjustment-row" key={id}>
                        <td colSpan={3} className="add-item-cell">
                          {id === "advanceAmount" && Number(value) > 0 ? (
                            <PaymentModeField
                              value={advanceMode}
                              onChange={setAdvanceMode}
                              name="advanceMode"
                              label="Advance paid by"
                              disabled={readOnly}
                            />
                          ) : null}
                        </td>
                        <th scope="row">
                          <label htmlFor={id}>{label}</label>
                        </th>
                        <td>
                          <input
                            id={id}
                            type="number"
                            inputMode="decimal"
                            min="0"
                            step="0.01"
                            placeholder="0"
                            value={value}
                            onChange={(event) => setValue(event.target.value)}
                            disabled={readOnly}
                          />
                        </td>
                        {!readOnly ? <td className="action-cell" /> : null}
                      </tr>
                    ))}
                  </>
                ) : null}
                <tr className="grand-total">
                  <td colSpan={3} className="add-item-cell">
                    {isFinalBill ? null : addButtons}
                  </td>
                  <th scope="row">TOTAL</th>
                  <td className="grand-total-amount">
                    <strong>{formatCurrency(payable)}</strong>
                  </td>
                  {!readOnly ? <td className="action-cell" /> : null}
                </tr>
              </tfoot>
            </table>
          </div>

          {/* Photos belong to the final bill. Older estimates may have some,
              which can still be seen and removed. */}
          {!readOnly && (isFinalBill || existingImages.length) ? (
            <div className="image-upload-section">
              <div className="section-heading">
                <div>
                  <h2>Customer images</h2>
                  {isFinalBill ? (
                    <p>
                      Each photo is printed on the left with its note on the
                      right, up to 8 on a page. Every new line of a note becomes
                      a bullet point.
                    </p>
                  ) : null}
                </div>
              </div>

              {isFinalBill ? (
                <div className="photo-actions">
                  <button
                    type="button"
                    className="button secondary"
                    onClick={openCamera}
                    disabled={saving}
                  >
                    <Camera size={18} />
                    Take photo
                  </button>
                  <label className="button secondary upload-button">
                    <UploadCloud size={18} />
                    Upload images
                    <input
                      type="file"
                      accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                      multiple
                      aria-label="Upload images"
                      onChange={handleFiles}
                      disabled={saving}
                    />
                  </label>
                  <input
                    ref={cameraInputRef}
                    type="file"
                    accept="image/*"
                    capture="environment"
                    aria-label="Take photo"
                    hidden
                    onChange={handleFiles}
                  />
                </div>
              ) : null}

              {photos.map((photo, index) => (
                <div className="photo-card" key={photo.id}>
                  {photo.images.map((image) => (
                    <div className="image-card" key={image.storagePath}>
                      <img src={image.imageUrl} alt={`Photo ${index + 1}`} />
                    </div>
                  ))}
                  {isFinalBill ? (
                    <div className="field photo-note">
                      <label htmlFor={`note-${photo.id}`}>
                        Note for photo {index + 1}
                      </label>
                      <GujaratiInput
                        multiline
                        id={`note-${photo.id}`}
                        value={photo.note}
                        onChange={(note) => updatePhotoNote(photo.id, note)}
                        disabled={saving}
                        maxLength={1000}
                        rows={3}
                        placeholder="Type one point, then press Enter for the next"
                      />
                    </div>
                  ) : null}
                  <button
                    type="button"
                    className="remove-row"
                    onClick={() => removePhotoGroup(photo)}
                    disabled={saving}
                    aria-label={`Remove photo ${index + 1}`}
                    title="Remove photo with its note"
                  >
                    <Trash2 size={18} />
                  </button>
                </div>
              ))}
              {preparingCount ? (
                <div className="photo-card is-preparing">
                  <div
                    className="spinner"
                    role="status"
                    aria-label="Preparing photos"
                  />
                </div>
              ) : null}

              {cameraOpen ? (
                <CameraDialog
                  onCapture={(file) => addPhotos([file])}
                  onClose={() => setCameraOpen(false)}
                />
              ) : null}
              {cropping ? <CropDialog key={cropping.url} {...cropping} /> : null}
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
                  : isFinalBill
                    ? "Save final bill"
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
