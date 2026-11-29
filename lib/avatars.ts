// The drawn faces anyone can have as their photo (public/avatars/<id>.svg).
export const AVATARS: { id: string; name: string }[] = [
  ["cat", "Cat"], ["dog", "Dog"], ["fox", "Fox"], ["bear", "Bear"], ["panda", "Panda"],
  ["rabbit", "Rabbit"], ["frog", "Frog"], ["owl", "Owl"], ["penguin", "Penguin"], ["koala", "Koala"],
  ["lion", "Lion"], ["chick", "Chick"], ["whale", "Whale"], ["octopus", "Octopus"], ["robot", "Robot"],
  ["ghost", "Ghost"], ["astronaut", "Astronaut"], ["longhair", "Long hair"], ["curls", "Curls and glasses"], ["bun", "Bun and glasses"],
].map(([id, name]) => ({ id, name }));
export const avatarUrl = (id: string) => `/avatars/${id}.svg`;
export const isAvatar = (url: unknown) => AVATARS.some((a) => avatarUrl(a.id) === url);
