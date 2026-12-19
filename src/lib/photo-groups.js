// Photos saved before there were groups belong to this one.
export const FIRST_GROUP_ID = "first";

export const getPhotoGroups = (estimate) =>
  estimate?.photoGroups?.length
    ? estimate.photoGroups
    : [{ id: FIRST_GROUP_ID, note: "" }];

export const createPhotoGroup = () => ({ id: crypto.randomUUID(), note: "" });

export const isInGroup = (image, group) =>
  (image.groupId || FIRST_GROUP_ID) === group.id;

// Each group with its photos. Groups with neither photos nor a note are left out.
export const groupPhotos = (groups, images) =>
  groups
    .map((group) => ({
      ...group,
      images: images.filter((image) => isInGroup(image, group)),
    }))
    .filter(({ images: groupImages, note }) => groupImages.length || note.trim());
