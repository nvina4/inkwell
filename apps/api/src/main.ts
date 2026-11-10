import { isRole } from '@inkwell/contracts';

const input: unknown = process.argv[2];
process.stdout.write(`${String(input)} is ${isRole(input) ? 'a valid' : 'NOT a valid'} role\n`);
