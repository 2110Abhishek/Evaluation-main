import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { FormButton } from '~/components/FormButton';
import { Input } from '~/components/ui/input';
import { Label } from '~/components/ui/label';
import { PasswordInputBox } from '~/components/ui/PasswordInputBox';
import { useAuth } from '~/context/AuthContext';
import { errorMessage } from '~/lib/api';

const Signup = () => {
	const [name, setName] = useState('');
	const [email, setEmail] = useState('');
	const [password, setPassword] = useState('');
	const [isLoading, setIsLoading] = useState(false);
	const navigate = useNavigate();
	const { register } = useAuth();

	const submitHandler = async () => {
		if (!name || !email || !password) {
			toast.error('Please enter all the details');
			return;
		}
		setIsLoading(true);
		try {
			await register(name, email, password);
			toast.success('Account created');
			navigate('/chats');
		} catch (error) {
			toast.error(errorMessage(error, 'Error in Signup'));
		} finally {
			setIsLoading(false);
		}
	};

	return (
		<form
			className='flex flex-col gap-4'
			onSubmit={(e) => {
				e.preventDefault();
				submitHandler();
			}}
		>
			<div id='first-name'>
				<Label>Name</Label>
				<Input placeholder='Enter Your Name' required type='text' maxLength={60} onChange={(e) => setName(e.target.value)} />
			</div>
			<div id='email'>
				<Label>Email</Label>
				<Input placeholder='Enter Your Email' required type='email' onChange={(e) => setEmail(e.target.value)} />
			</div>

			<PasswordInputBox title='Password (min. 8 characters)' name='password' id='password' placeholder='Password' required value={password} onChange={(e) => setPassword(e.target.value)} />

			<FormButton className='w-full bg-customPurple' type='submit' text='Sign Up' isLoading={isLoading} />
		</form>
	);
};

export default Signup;
