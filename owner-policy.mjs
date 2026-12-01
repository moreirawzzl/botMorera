export const additionalOwner='5511985822832@s.whatsapp.net';
export const permanentOwners=principal=>[principal,additionalOwner].filter(Boolean);
export const isPermanentOwner=(ids,principal)=>permanentOwners(principal).some(id=>ids.has(id));
