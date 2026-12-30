import { Mongoose } from 'mongoose';

/**
 * The chat's own Mongoose, with its own connection and models. The chat can run inside a website's
 * backend, which may use Mongoose too and have a `Message` model of its own. The shared default
 * instance would mix the two.
 */
export const mongo = new Mongoose();
