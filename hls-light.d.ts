// hls.js@1.7.5 ships a "./light" export without a types condition; the light
// build exposes the same default export surface this app uses.
declare module "hls.js/light" {
  import Hls from "hls.js";
  export default Hls;
}
