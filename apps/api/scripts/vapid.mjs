/* eslint-disable no-console -- prints the keys for the operator */
// Prints a new VAPID key pair for Web Push. Put both into .env.
import webpush from 'web-push';

const keys = webpush.generateVAPIDKeys();
console.log(`VAPID_PUBLIC_KEY=${keys.publicKey}`);
console.log(`VAPID_PRIVATE_KEY=${keys.privateKey}`);
