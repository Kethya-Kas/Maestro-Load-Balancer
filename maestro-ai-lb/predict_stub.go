//go:build !onnx

package main

import "fmt"

// useONNX reports whether native ONNX inference is requested.
// With the default build (no -tags onnx) this always returns false.
func useONNX() bool {
	return false
}

// predictONNX is a stub when the binary is compiled without the onnx build tag.
// To enable native in-process inference, build with:
//
//	go build -tags onnx ./...
//
// and ensure ORT_LIB_PATH and ONNX_MODEL_PATH env vars are set, or accept
// the defaults (/usr/lib/libonnxruntime.so and models/champion.onnx).
func predictONNX(cpu, queue, mem, stor float64) (float64, error) {
	return 0, fmt.Errorf("ONNX support not compiled; build with -tags onnx")
}
