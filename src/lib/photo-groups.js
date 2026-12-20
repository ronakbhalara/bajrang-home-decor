// Every photo of a final bill has its own note. They are saved as groups of one
// photo, because older bills have groups of several photos that share a note.

// Photos saved before there were groups belong to this one.
export const FIRST_GROUP_ID = "first";

const getGroupId = (image) => image.groupId || FIRST_GROUP_ID;

export const createPhotoGroup = () => ({ id: crypto.randomUUID(), note: "" });

export const isInGroup = (image, group) => getGroupId(image) === group.id;

// Each group with its photos. Groups with neither photos nor a note are left out.
export const groupPhotos = (groups, images) =>
  groups
    .map((group) => ({
      ...group,
      images: images.filter((image) => isInGroup(image, group)),
    }))
    .filter(({ images: groupImages, note }) => groupImages.length || note.trim());

// The groups and images of a saved bill, with every photo in a group of its
// own. A note that several photos shared stays with the first of them.
export const splitPhotoGroups = ({ photoGroups = [], images = [] }) => {
  // An estimate has no notes, so the groups of its photos are not saved.
  const savedIds = new Set(photoGroups.map(({ id }) => id));
  const missingIds = new Set(
    images.map(getGroupId).filter((id) => !savedIds.has(id)),
  );
  const photos = groupPhotos(
    [...photoGroups, ...[...missingIds].map((id) => ({ id, note: "" }))],
    images,
  ).flatMap(({ images: groupImages, ...group }) =>
    groupImages.length
      ? groupImages.map((image, index) => {
          const id = index ? `${group.id}-${index + 1}` : group.id;
          return {
            group: { id, note: index ? "" : group.note },
            image: { ...image, groupId: id },
          };
        })
      : [{ group, image: null }],
  );
  return {
    photoGroups: photos.map(({ group }) => group),
    images: photos.flatMap(({ image }) => image || []),
  };
};
