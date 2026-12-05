import base from '@club/config/eslint/base';

export default [...base, { ignores: ['prisma/migrations/**'] }];
