import { Canvas } from "@react-three/fiber";
import { Float, MeshDistortMaterial, OrbitControls, Sparkles } from "@react-three/drei";
export default function Hero3D() {
  return (
    <Canvas camera={{ position: [0, 0, 5.5], fov: 45 }} dpr={[1, 1.5]}>
      <ambientLight intensity={0.8} /><directionalLight position={[3, 3, 3]} intensity={2.4} /><pointLight position={[-4, -2, 2]} color="#ff5fa2" intensity={50} />
      <Float speed={2} floatIntensity={1.4}>
        <mesh><icosahedronGeometry args={[1.3, 14]} /><MeshDistortMaterial color="#9b6bff" distort={0.5} speed={2.4} roughness={0.08} metalness={0.7} /></mesh>
        <mesh scale={1.55}><icosahedronGeometry args={[1, 1]} /><meshBasicMaterial color="#c6ff3d" wireframe transparent opacity={0.35} /></mesh>
      </Float>
      <Float speed={3} rotationIntensity={2.5}><mesh position={[2.2, 1.2, -0.5]}><torusGeometry args={[0.5, 0.16, 24, 64]} /><meshStandardMaterial color="#c6ff3d" metalness={0.8} roughness={0.2} /></mesh></Float>
      <Float speed={2.5} rotationIntensity={2.5}><mesh position={[-2.3, -1.1, 0]}><octahedronGeometry args={[0.55]} /><meshStandardMaterial color="#ff5fa2" metalness={0.7} roughness={0.2} /></mesh></Float>
      <Float speed={2}><mesh position={[-1.9, 1.5, -1]}><boxGeometry args={[0.5, 0.5, 0.5]} /><meshStandardMaterial color="#5b8cff" metalness={0.8} roughness={0.2} /></mesh></Float>
      <Sparkles count={60} scale={7} size={3} speed={0.6} color="#ffffff" />
      <OrbitControls enableZoom={false} enablePan={false} autoRotate autoRotateSpeed={1.6} />
    </Canvas>
  );
}
